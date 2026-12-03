// 微信小游戏适配入口（可直接导入「微信开发者工具」运行）
// 如需接入正式广告位，只需在下方填入你的微信流量主 adUnitId：
var WX_AD_CONFIG = {
  rewardedAdUnitId: '',     // 例如: 'adunit-xxxxxxxxxxxxxxxx'
  interstitialAdUnitId: ''  // 例如: 'adunit-yyyyyyyyyyyyyyyy'
};

var sys = wx.getSystemInfoSync();
var mainCanvas = wx.createCanvas();
var _listeners = {};
mainCanvas.addEventListener = function (t, fn) { (_listeners[t] = _listeners[t] || []).push(fn); };
mainCanvas.setPointerCapture = function () {};
mainCanvas.getBoundingClientRect = function () {
  return { left: 0, top: 0, width: sys.windowWidth, height: sys.windowHeight };
};
mainCanvas.style = {};

function emitPointer(type, touch) {
  var list = _listeners[type] || [];
  var ev = {
    clientX: touch.clientX, clientY: touch.clientY,
    pointerId: touch.identifier || 1, pointerType: 'touch',
    preventDefault: function () {}
  };
  for (var i = 0; i < list.length; i++) list[i](ev);
}
wx.onTouchStart(function (e) { if (e.touches && e.touches[0]) emitPointer('pointerdown', e.touches[0]); });
wx.onTouchMove(function (e) { if (e.touches && e.touches[0]) emitPointer('pointermove', e.touches[0]); });
wx.onTouchEnd(function (e) { emitPointer('pointerup', (e.changedTouches && e.changedTouches[0]) || { clientX: 0, clientY: 0 }); });
wx.onTouchCancel(function (e) { emitPointer('pointercancel', { clientX: 0, clientY: 0 }); });

globalThis.window = globalThis;
globalThis.innerWidth = sys.windowWidth;
globalThis.innerHeight = sys.windowHeight;
globalThis.devicePixelRatio = sys.pixelRatio || 2;
globalThis.location = { search: '' };
globalThis.addEventListener = function () {};
globalThis.navigator = { vibrate: function () { try { wx.vibrateShort({ type: 'light' }); } catch (e) {} } };
globalThis.document = {
  getElementById: function () { return mainCanvas; },
  createElement: function (tag) { return tag === 'canvas' ? wx.createCanvas() : {}; }
};
if (!globalThis.performance) globalThis.performance = { now: function () { return Date.now(); } };

(function () {
'use strict';

/* ============================================================================
   肌肤护理 · 沉浸式轻疗愈版
   单文件零依赖 · 390×844 逻辑画布 · 高清 Retina 渲染 · Web Audio ASMR 合成
   ========================================================================== */

var W = 390, H = 844;
var DPR = Math.min(window.devicePixelRatio || 1, 2);
var HANDLE_DX = 62, HANDLE_DY = 104;
var HANDLE_ANG = Math.atan2(HANDLE_DY, HANDLE_DX); // ~1.033 rad，工具手柄正好落在指尖下方的握持区
var GRAB_PAD = 14;
var ALIGN_MIN = 0.62;
var REVERSE_DOT = -0.68;
var SLIP_BELOW = 0.20;
var REVERSE_PENALTY = 0.12;
var REVERSE_COOLDOWN = 340;
var STORAGE_KEY = 'skincare_immersive_v2';

var cv = document.getElementById('cv');
var ctx = cv.getContext('2d');

/* ---------------------------------------------------------------- 工具函数 */
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  var t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w * 0.5, h * 0.5);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function hitRect(p, r) {
  return r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}
function distToSegment(px, py, ax, ay, bx, by) {
  var vx = bx - ax, vy = by - ay;
  var l2 = vx * vx + vy * vy;
  if (l2 < 1e-4) return Math.hypot(px - ax, py - ay);
  var t = clamp(((px - ax) * vx + (py - ay) * vy) / l2, 0, 1);
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}
function vibrate(pat) {
  try { if (navigator.vibrate) navigator.vibrate(pat); } catch (e) {}
}

/* ---------------------------------------------------------------- 平台适配与微信小游戏广告层 */
var Platform = {
  isWeChat: typeof wx !== 'undefined' && typeof wx.getSystemInfoSync === 'function',
  getStorage: function (k) {
    try {
      if (this.isWeChat && wx.getStorageSync) return wx.getStorageSync(k) || '';
      return localStorage.getItem(k) || '';
    } catch (e) { return ''; }
  },
  setStorage: function (k, v) {
    try {
      if (this.isWeChat && wx.setStorageSync) { wx.setStorageSync(k, v); return; }
      localStorage.setItem(k, v);
    } catch (e) {}
  }
};

var AdManager = (function () {
  var cfg = { rewardedAdUnitId: '', interstitialAdUnitId: '' };
  var rewardAd = null, interAd = null, lastInterT = 0;
  return {
    init: function (opts) {
      if (opts) {
        cfg.rewardedAdUnitId = opts.rewardedAdUnitId || '';
        cfg.interstitialAdUnitId = opts.interstitialAdUnitId || '';
      }
      if (Platform.isWeChat && cfg.rewardedAdUnitId && wx.createRewardedVideoAd) {
        rewardAd = wx.createRewardedVideoAd({ adUnitId: cfg.rewardedAdUnitId });
        rewardAd.onError(function () {});
      }
      if (Platform.isWeChat && cfg.interstitialAdUnitId && wx.createInterstitialAd) {
        interAd = wx.createInterstitialAd({ adUnitId: cfg.interstitialAdUnitId });
        interAd.onError(function () {});
      }
    },
    showRewarded: function (onReward, onCancel) {
      if (rewardAd) {
        var handler = function (res) {
          rewardAd.offClose(handler);
          if (!res || res.isEnded) { if (onReward) onReward(); }
          else if (onCancel) onCancel();
        };
        rewardAd.onClose(handler);
        rewardAd.show().catch(function () {
          rewardAd.load().then(function () { return rewardAd.show(); }).catch(function () {
            if (onCancel) onCancel();
          });
        });
      } else {
        // Web 预览环境直通回调，方便开发测试
        if (onReward) onReward();
      }
    },
    showInterstitial: function () {
      var now = Date.now();
      if (now - lastInterT < 60000) return; // 60 秒冷却防打扰
      if (interAd) {
        lastInterT = now;
        interAd.show().catch(function () {});
      }
    }
  };
})();

/* ---------------------------------------------------------------- 存档 */
function loadSave() {
  try {
    var raw = Platform.getStorage(STORAGE_KEY);
    var d = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : { stars: {}, best: {}, endlessCount: 0, perfectTypes: {} };
    if (!d.stars) d.stars = {};
    if (!d.best) d.best = {};
    if (!d.endlessCount) d.endlessCount = 0;
    if (!d.perfectTypes) d.perfectTypes = {};
    return d;
  } catch (e) { return { stars: {}, best: {}, endlessCount: 0, perfectTypes: {} }; }
}
function savePerfectTrophy(type) {
  try {
    var d = loadSave();
    d.perfectTypes[type] = (d.perfectTypes[type] || 0) + 1;
    Platform.setStorage(STORAGE_KEY, JSON.stringify(d));
  } catch (e) {}
}
function getPerfectCollectionCount(save) {
  if (!save || !save.perfectTypes) return 0;
  return Object.keys(save.perfectTypes).length;
}
function saveProgress(levelId, stars, score) {
  try {
    var d = loadSave();
    if (levelId === 'endless') {
      d.endlessCount = (d.endlessCount || 0) + 1;
    } else {
      d.stars[levelId] = Math.max(d.stars[levelId] || 0, stars);
      d.best[levelId] = Math.max(d.best[levelId] || 0, score);
    }
    Platform.setStorage(STORAGE_KEY, JSON.stringify(d));
  } catch (e) {}
}
function isLevelUnlocked(idx, save) {
  if (idx <= 0) return true;
  var prev = LEVELS[idx - 1];
  return !!(prev && save && save.stars && (save.stars[prev.id] || 0) > 0);
}
function getClearedCount(save) {
  var c = 0;
  for (var i = 0; i < LEVELS.length; i++) {
    if (save && save.stars && (save.stars[LEVELS[i].id] || 0) > 0) c++;
  }
  return c;
}
function isEndlessUnlocked(save) {
  return getClearedCount(save) >= LEVELS.length;
}
function getNextPlayableLevel(save) {
  for (var i = 0; i < LEVELS.length; i++) {
    if (!save || !save.stars || !(save.stars[LEVELS[i].id] || 0)) return i;
  }
  return -1;
}

/* ============================================================================
   1. Web Audio API 程序化 ASMR 音效引擎
   ========================================================================== */
var Audio = (function () {
  var ac = null, noiseBuf = null, muted = false;
  var lastFoamT = 0, lastPullT = 0;

  function ensure() {
    if (muted) return null;
    if (!ac) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
      // 生成 1.5 秒柔和粉红噪声缓冲
      var len = Math.floor(ac.sampleRate * 1.5);
      noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      var ch = noiseBuf.getChannelData(0);
      var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (var i = 0; i < len; i++) {
        var white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        ch[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
      }
    }
    if (ac.state === 'suspended') ac.resume().catch(function () {});
    return ac;
  }

  function playNoise(dur, freq, q, gainVal, type) {
    var c = ensure(); if (!c || !noiseBuf) return;
    var now = c.currentTime;
    var src = c.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    var flt = c.createBiquadFilter();
    flt.type = type || 'bandpass';
    flt.frequency.setValueAtTime(freq, now);
    flt.Q.setValueAtTime(q || 1.2, now);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.02, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(flt); flt.connect(g); g.connect(c.destination);
    src.start(now, Math.random() * 0.8);
    src.stop(now + dur + 0.02);
  }

  function playTone(f0, f1, dur, gainVal, wave, delay) {
    var c = ensure(); if (!c) return;
    var now = c.currentTime + (delay || 0);
    var osc = c.createOscillator();
    osc.type = wave || 'sine';
    osc.frequency.setValueAtTime(f0, now);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), now + dur);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g); g.connect(c.destination);
    osc.start(now); osc.stop(now + dur + 0.02);
  }

  var ambSrc = null, ambGain = null, ambLfo = null, ambOn = true;

  function syncAmbient() {
    if (!ac || !noiseBuf) return;
    if (muted || !ambOn) {
      if (ambGain) {
        try { ambGain.gain.setTargetAtTime(0.0001, ac.currentTime, 0.25); } catch (e) {}
      }
      return;
    }
    if (!ambSrc) {
      try {
        ambSrc = ac.createBufferSource();
        ambSrc.buffer = noiseBuf;
        ambSrc.loop = true;
        var flt = ac.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(340, ac.currentTime);
        flt.Q.setValueAtTime(0.7, ac.currentTime);

        ambGain = ac.createGain();
        ambGain.gain.setValueAtTime(0.0001, ac.currentTime);

        // 缓慢呼吸起伏调制，营造美容院暖风/轻雾氛围
        ambLfo = ac.createOscillator();
        ambLfo.type = 'sine';
        ambLfo.frequency.setValueAtTime(0.16, ac.currentTime);
        var lfoG = ac.createGain();
        lfoG.gain.setValueAtTime(85, ac.currentTime);
        ambLfo.connect(lfoG);
        lfoG.connect(flt.frequency);

        ambSrc.connect(flt);
        flt.connect(ambGain);
        ambGain.connect(ac.destination);
        ambSrc.start();
        ambLfo.start();
      } catch (e) {}
    }
    if (ambGain) {
      try { ambGain.gain.setTargetAtTime(0.026, ac.currentTime, 0.5); } catch (e) {}
    }
  }

  return {
    unlock: function () { ensure(); syncAmbient(); },
    isMuted: function () { return muted; },
    toggleMute: function () { muted = !muted; syncAmbient(); if (!muted) this.tap(); return muted; },
    isAmbientOn: function () { return ambOn && !muted; },
    toggleAmbient: function () { ambOn = !ambOn; ensure(); syncAmbient(); if (ambOn && !muted) this.tap(); return ambOn; },
    spaDrop: function () {
      if (muted || !ambOn) return;
      playTone(1180 + Math.random() * 260, 760, 0.22, 0.018, 'sine');
    },
    tap: function () {
      playTone(540, 420, 0.05, 0.05, 'sine');
    },
    toolSwitch: function () {
      playTone(680, 920, 0.06, 0.045, 'triangle');
      playNoise(0.03, 2800, 2.0, 0.06, 'highpass');
    },
    grab: function () {
      // 轻脆金属镊子夹合声
      playNoise(0.028, 3600, 2.5, 0.14, 'bandpass');
      playTone(1100, 740, 0.035, 0.04, 'triangle');
      vibrate(8);
    },
    pullTick: function (progress) {
      var now = performance.now();
      if (now - lastPullT < 90) return;
      lastPullT = now;
      var f = 320 + progress * 440;
      playNoise(0.045, 1400 + progress * 1200, 2.2, 0.07, 'bandpass');
      playTone(f, f * 1.08, 0.04, 0.022, 'sine');
    },
    pluck: function () {
      // 拔毛成功瞬间：清脆弹性“啵！”
      playTone(260, 720, 0.065, 0.11, 'sine');
      playTone(720, 310, 0.09, 0.07, 'sine', 0.045);
      playNoise(0.05, 2200, 1.5, 0.16, 'bandpass');
      vibrate(18);
    },
    pop: function () {
      // 黑头/痘根挤出瞬间：饱满柔和“噗叽啵！”
      playTone(180, 520, 0.09, 0.13, 'sine');
      playTone(520, 280, 0.11, 0.08, 'sine', 0.06);
      playNoise(0.075, 1100, 1.4, 0.22, 'bandpass');
      vibrate([12, 18, 14]);
    },
    burst: function () {
      // 大痘爆浆瞬间：饱满湿润的“噗滋！”释放感
      playTone(150, 420, 0.07, 0.15, 'sine');
      playTone(380, 140, 0.14, 0.10, 'triangle', 0.04);
      playNoise(0.14, 1450, 0.9, 0.28, 'bandpass');
      playNoise(0.09, 2800, 1.4, 0.14, 'highpass');
      vibrate([18, 22, 26]);
    },
    wipe: function () {
      // 棉签擦拭爆浆：柔和丝滑的擦拭音
      var now = performance.now();
      if (now - lastPullT < 95) return;
      lastPullT = now;
      playNoise(0.09, 1050, 0.9, 0.09, 'lowpass');
    },
    soothe: function () {
      // 棉签软化/舒缓完成：水润柔和微光
      playNoise(0.12, 900, 1.0, 0.10, 'lowpass');
      playTone(523.25, 659.25, 0.22, 0.055, 'sine');
      playTone(783.99, 1046.5, 0.28, 0.04, 'sine', 0.07);
      vibrate(10);
    },
    pick: function () {
      // 挑针轻轻挑开角质层
      playNoise(0.05, 3200, 3.0, 0.11, 'bandpass');
      playTone(880, 1180, 0.055, 0.035, 'sine');
      vibrate(6);
    },
    pierce: function () {
      // 刺破薄薄表皮瞬间的微脆释放感（"啵嘶"一小声）
      playNoise(0.04, 4200, 2.2, 0.20, 'highpass');
      playTone(620, 240, 0.065, 0.10, 'triangle');
      playTone(1350, 880, 0.04, 0.05, 'sine', 0.015);
      vibrate([12, 16]);
    },
    wince: function () {
      // 用错工具或过猛的轻微钝感
      playTone(190, 120, 0.12, 0.09, 'triangle');
      playNoise(0.06, 550, 1.2, 0.10, 'lowpass');
      vibrate([10, 25, 10]);
    },
    yelp: function () {
      // 待接入真人实录痛呼 MP3；当前用轻柔触觉顿挫提示代替
      playTone(180, 115, 0.11, 0.08, 'triangle');
      playNoise(0.055, 620, 1.1, 0.09, 'lowpass');
      vibrate([16, 22, 16]);
    },
    grunt: function () {
      // 待接入真人实录冷哼 MP3；当前用轻柔低钝提示代替
      playTone(165, 110, 0.10, 0.07, 'sine');
      vibrate([12, 18]);
    },
    blissHum: function () {
      // 待接入真人实录舒坦轻哼 MP3；当前用清透治愈泛音代替
      playTone(587.33, 880, 0.22, 0.04, 'sine', 0.04);
    },
    slip: function () {
      playTone(340, 180, 0.08, 0.06, 'sine');
    },
    foam: function (speedNorm) {
      var now = performance.now();
      if (now - lastFoamT < 75) return;
      lastFoamT = now;
      var vol = 0.07 + clamp(speedNorm, 0, 1) * 0.13;
      playNoise(0.11, 1300 + speedNorm * 900, 1.1, vol, 'bandpass');
    },
    steam: function () {
      var now = performance.now();
      if (now - lastFoamT < 90) return;
      lastFoamT = now;
      playNoise(0.16, 2100, 0.7, 0.11, 'bandpass');
    },
    drop: function () {
      var now = performance.now();
      if (now - lastPullT < 130) return;
      lastPullT = now;
      playTone(620, 1280, 0.08, 0.08, 'sine');
      playTone(1280, 880, 0.07, 0.04, 'sine', 0.04);
      vibrate(6);
    },
    roll: function () {
      var now = performance.now();
      if (now - lastFoamT < 95) return;
      lastFoamT = now;
      playNoise(0.10, 680, 1.5, 0.08, 'lowpass');
      playTone(460, 520, 0.08, 0.025, 'sine');
    },
    peel: function (prog) {
      var now = performance.now();
      if (now - lastPullT < 85) return;
      lastPullT = now;
      playNoise(0.08, 2400 + prog * 1400, 1.8, 0.13, 'bandpass');
      vibrate(5);
    },
    scrub: function () {
      var now = performance.now();
      if (now - lastFoamT < 85) return;
      lastFoamT = now;
      playTone(1650, 1720, 0.08, 0.022, 'sine');
      playNoise(0.08, 3200, 2.0, 0.08, 'bandpass');
    },
    patDry: function () {
      // 拍干收尾：清透治愈和弦
      var notes = [523.25, 659.25, 783.99, 987.77];
      for (var i = 0; i < notes.length; i++) {
        playTone(notes[i], notes[i] * 1.005, 0.55, 0.055, 'sine', i * 0.08);
      }
      playNoise(0.28, 1800, 0.9, 0.07, 'lowpass');
      vibrate([10, 30, 15]);
    },
    complete: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        playTone(notes[i], notes[i], 0.45, 0.06, 'sine', i * 0.09);
      }
    }
  };
})();

/* ============================================================================
   2. 关卡配置（6 关，每关拥有专属人脸部位解剖光影 + 护理情绪台词）
   ========================================================================== */
var TOOLS_META = {
  steam:    { name: '温热喷雾', sub: '蒸开软化', tab: 'prep' },
  cotton:   { name: '温润棉签', sub: '擦净舒缓', tab: 'prep' },
  tweezer:  { name: '精细镊',   sub: '拔毛撕皮', tab: 'clean' },
  ring:     { name: '粉刺环',   sub: '挤痘黑头', tab: 'clean' },
  pick:     { name: '极细挑针', sub: '刺破表皮', tab: 'clean' },
  strip:    { name: '撕拉鼻贴', sub: '整片拔除', tab: 'clean' },
  scrubber: { name: '铲皮机',   sub: '微震清油', tab: 'clean' },
  serum:    { name: '收敛精华', sub: '滴管缩孔', tab: 'repair' },
  roller:   { name: '冰镇滚轮', sub: '冰敷退红', tab: 'repair' }
};

var TOOL_TABS = [
  { id: 'prep',   label: '① 准备软化' },
  { id: 'clean',  label: '② 精细清理' },
  { id: 'repair', label: '③ 收敛修复' }
];

var LEVELS = [
  {
    id: 1,
    name: '眉边杂毛',
    area: 'brow',
    areaTag: '眉骨特写',
    verb: '清理',
    tool: 'tweezer',
    tools: ['tweezer'],
    newTools: ['tweezer'],
    introLine: '先认识【精细镊】：按住手柄夹住杂毛，顺毛流慢拉拔出～',
    hint: '按住镊子手柄，夹住杂毛顺虚线方向慢慢拉出',
    force: { low: 18, high: 230 },
    targets: [
      { type: 'hair', id: 'h1', x: 132, y: 472, ang: -74, len: 52, hidden: 84, width: 5.5, grade: '粗杂毛', bend: 0.08 },
      { type: 'hair', id: 'h2', x: 214, y: 446, ang: -102, len: 46, hidden: 92, width: 4.6, grade: '普通杂毛', bend: -0.10 },
      { type: 'hair', id: 'h3', x: 276, y: 504, ang: -80, len: 42, hidden: 100, width: 3.8, grade: '细杂毛', bend: -0.05 }
    ]
  },
  {
    id: 2,
    name: '鼻尖黑头',
    area: 'nose',
    areaTag: '鼻梁特写',
    verb: '清理',
    tool: 'strip',
    tools: ['strip', 'steam', 'tweezer'],
    newTools: ['strip', 'steam'],
    introLine: '新工具【鼻贴】整片撕黑头群，【热喷雾】蒸软大黑头栓再用镊子拔！',
    hint: '鼻贴：按住撕拉黑头群；大黑头栓：先热喷软化 → 精细镊拔出',
    need: 75,
    force: { low: 18, high: 220 },
    targets: [
      { type: 'pore_cluster', id: 'pc1', x: 195, y: 394, ang: -90, size: 42, grade: '鼻梁黑头群', need: 88 },
      { type: 'giant_blackhead', id: 'g0', x: 146, y: 526, ang: -82, size: 11.8, soft: 0, need: 82, grade: '大号黑头栓', force: { low: 18, high: 195 } },
      { type: 'giant_blackhead', id: 'g1', x: 256, y: 564, ang: -86, size: 13.8, soft: 0, need: 92, grade: '陈年黑头栓', force: { low: 16, high: 190 } }
    ]
  },
  {
    id: 3,
    name: '下巴爆痘',
    area: 'chin',
    areaTag: '下巴特写',
    verb: '护理',
    tool: 'ring',
    tools: ['ring', 'cotton'],
    newTools: ['ring', 'cotton'],
    introLine: '新工具【粉刺环】按压挤爆成熟痘，【棉签】擦净爆浆并舒缓红痘！',
    hint: '成熟大痘：粉刺环挤爆 → 棉签擦净 → 粉刺环挤出痘根；红痘：棉签舒缓',
    need: 85,
    force: { low: 14, high: 195 },
    targets: [
      { type: 'pimple', id: 'p1', state: 'mature', x: 132, y: 426, size: 14.5, grade: '成熟爆浆痘' },
      { type: 'pimple', id: 'p2', state: 'inflamed', x: 262, y: 502, size: 13, grade: '泛红敏感痘' },
      { type: 'pimple', id: 'p3', state: 'mature', x: 184, y: 586, size: 13.5, grade: '成熟爆浆痘' }
    ]
  },
  {
    id: 4,
    name: '鼻翼卷毛',
    area: 'wing',
    areaTag: '鼻翼特写',
    verb: '清理',
    tool: 'pick',
    tools: ['pick', 'tweezer'],
    newTools: ['pick'],
    introLine: '新工具【极细挑针】轻刺表皮露出小毛尖，再换【精细镊】慢慢抽出！',
    hint: '极细挑针刺破表皮只探出小毛尖 → 精细镊沿卷曲轨迹抽出',
    need: 98,
    force: { low: 14, high: 195 },
    targets: [
      { type: 'underhair', id: 'u1', coilStyle: 'spiral', x: 124, y: 356, ang: -28, gx: 0.883, gy: -0.469, len: 30, hidden: 108, need: 102, width: 3.4, grade: '皮下螺旋毛', open: 0 },
      { type: 'underhair', id: 'u2', coilStyle: 'loop', x: 176, y: 472, ang: -18, gx: 0.951, gy: -0.309, len: 28, hidden: 104, need: 98, width: 3.3, grade: '皮下回勾毛', open: 0 },
      { type: 'underhair', id: 'u3', coilStyle: 'swave', x: 260, y: 562, ang: -42, gx: 0.743, gy: -0.669, len: 28, hidden: 106, need: 100, width: 3.2, grade: '皮下S形毛', open: 0 }
    ]
  },
  {
    id: 5,
    name: '嘴角清油',
    area: 'mouth',
    areaTag: '嘴角特写',
    verb: '清理',
    tool: 'scrubber',
    tools: ['scrubber', 'steam', 'tweezer'],
    newTools: ['scrubber'],
    introLine: '新工具【铲皮机】微震滑过清走表层油脂带，干皮先热喷再撕净！',
    hint: '铲皮机贴皮滑过清油脂带；干裂起皮：热喷软化 → 精细镊撕净',
    alignMin: 0.68,
    need: 85,
    force: { low: 15, high: 210 },
    targets: [
      { type: 'sebum_patch', id: 'sp1', x: 186, y: 396, ang: 0, size: 42, grade: '表层油脂白头带', need: 90 },
      { type: 'dryskin', id: 'd1', x: 132, y: 512, ang: -55, size: 22, soft: 0, need: 80, grade: '嘴角起皮' },
      { type: 'dryskin', id: 'd2', x: 254, y: 556, ang: -110, size: 20, soft: 0, need: 80, grade: '嘴角起皮' }
    ]
  },
  {
    id: 6,
    name: '眼周修护',
    area: 'eye',
    areaTag: '眼下特写',
    verb: '护理',
    tool: 'pick',
    tools: ['pick', 'ring', 'serum', 'roller'],
    newTools: ['serum', 'roller'],
    introLine: '挑针配粉刺环清脂肪粒与黑头，再用新工具【精华】缩孔【冰滚轮】退红！',
    hint: '脂肪粒：挑针开孔 → 粉刺环弹珠；清完用收敛精华缩孔、冰滚轮退红',
    need: 78,
    force: { low: 14, high: 200 },
    targets: [
      { type: 'milia', id: 'm1', x: 126, y: 410, size: 8.8, open: 0, grade: '眼周脂肪粒' },
      { type: 'milia', id: 'm2', x: 254, y: 438, size: 8.2, open: 0, grade: '眼周脂肪粒' },
      { type: 'blackhead', id: 'b1', x: 196, y: 546, ang: -85, size: 11.2, fused: 0, soft: 1, need: 72, grade: '眼周黑头', force: { low: 16, high: 200 } }
    ]
  },
  {
    id: 7,
    name: '耳后深清',
    area: 'ear',
    areaTag: '耳廓特写',
    verb: '清理',
    tool: 'steam',
    tools: ['steam', 'cotton', 'ring', 'pick', 'tweezer', 'serum'],
    introLine: '所有工具都学会啦！耳后综合挑战：热喷、爆痘、挑毛、缩孔全用上！',
    hint: '按需切换已学工具，也可点击上方「一键切换」快捷换工具',
    need: 80,
    force: { low: 15, high: 205 },
    targets: [
      { type: 'giant_blackhead', id: 'g1', x: 154, y: 368, ang: -76, size: 14, soft: 0, need: 94, grade: '陈年黑头栓' },
      { type: 'pimple', id: 'p1', state: 'mature', x: 264, y: 432, size: 14, grade: '成熟爆浆痘' },
      { type: 'underhair', id: 'u1', coilStyle: 'loop', x: 162, y: 526, ang: -22, gx: 0.927, gy: -0.375, len: 28, hidden: 104, need: 98, width: 3.3, grade: '皮下回勾毛', open: 0 },
      { type: 'milia', id: 'm1', x: 274, y: 584, size: 8.6, open: 0, grade: '耳周脂肪粒' }
    ]
  },
  {
    id: 8,
    name: '约会前全套',
    area: 'cheek',
    areaTag: '面颊特写',
    verb: '清理',
    tool: 'steam',
    tools: ['steam', 'cotton', 'strip', 'scrubber', 'pick', 'ring', 'tweezer', 'serum', 'roller'],
    introLine: '终极约会全套 SPA！9 件工具全解锁，左右滑托盘或点一键切换轻松搞定！',
    hint: '左右滑动工具栏或点「一键切换」，清完用精华+冰滚轮收尾',
    checklist: true,
    need: 80,
    force: { low: 15, high: 205 },
    targets: [
      { type: 'pore_cluster', id: 'pc1', x: 132, y: 342, ang: -90, size: 36, grade: '鼻侧黑头群', need: 82 },
      { type: 'underhair', id: 'u1', coilStyle: 'spiral', x: 268, y: 366, ang: -24, gx: 0.914, gy: -0.407, len: 28, hidden: 104, need: 98, width: 3.4, grade: '皮下螺旋毛', open: 0 },
      { type: 'pimple', id: 'p1', state: 'mature', x: 126, y: 472, size: 13.8, grade: '成熟爆浆痘' },
      { type: 'sebum_patch', id: 'sp1', x: 262, y: 486, ang: 0, size: 36, grade: '面颊油脂带', need: 84 },
      { type: 'dryskin', id: 'd1', x: 126, y: 586, ang: -70, size: 21, soft: 0, need: 80, grade: '干裂起皮' },
      { type: 'giant_blackhead', id: 'g1', x: 264, y: 594, ang: -88, size: 13.5, soft: 0, need: 90, grade: '陈年黑头栓' }
    ]
  }
];

/* ============================================================================
   3. 全局状态
   ========================================================================== */
var S = {
  phase: 'title',       // title | play | wash | result
  level: 0,
  hairs: [],
  holding: -1,
  hovered: -1,
  tool: 'tweezer',
  trayScroll: 0,
  trayTargetScroll: 0,
  trayDragging: false,
  trayDragX: 0,
  trayDragMoved: 0,
  pulseTool: null,      // 提示需要切换的工具名
  pulseT: 0,
  repairBonus: 0,
  compareSplit: 0.5,    // 结算页前后对比滑块位置 (0..1)
  draggingCompare: false,
  pointer: { x: W * 0.5, y: H * 0.68, type: 'mouse', down: false, seen: false },
  tip: { x: W * 0.5, y: H * 0.68 },
  slips: 0,
  reverses: 0,
  rough: 0,
  wrong: 0,
  chips: 0,
  pokes: 0,
  plucks: 0,
  particles: [],
  flying: [],
  trophies: [],         // 白瓷战利品盘：记录本关清理出的战利品
  customLevel: null,    // 无尽随机客人关卡配置
  spaDropT: 8,          // SPA 环境水滴微音计时
  floats: [],           // 治愈飘字 ("干净!" / "软化完成" 等)
  sparkles: [],         // 洁净星光
  shakeAmt: 0,          // 微镜头弹性震动
  wash: null,
  washDone: false,
  result: null,
  resultT: 0,
  endAt: 0,
  t: 0,
  scale: 1,
  firstActionDone: false,
  // 男朋友实时情绪系统
  bf: {
    mood: 'calm',       // calm | happy | wince | bliss
    line: '',
    timer: 0,
    blinkT: 2.5,
    blinking: false
  },
  // UI 可点击热区
  ui: {
    trayRect: null,
    trayBtns: [],
    quickSwitch: null,
    hudBack: null,
    hudRestart: null,
    hudMute: null,
    titlePlay: null,
    titleEndless: null,
    titleAmbient: null,
    titleLevels: [],
    compareRect: null,
    resultNext: null,
    resultReplay: null,
    resultHome: null
  }
};

function curLevel() {
  return S.customLevel || LEVELS[S.level];
}
var beforeCanvas = document.createElement('canvas');
var afterCanvas = document.createElement('canvas');

function setBfReaction(mood, line, duration) {
  S.bf.mood = mood;
  S.bf.line = line;
  S.bf.timer = duration || 2.6;
}

/* ============================================================================
   4. 局部弹性皮肤形变场（轻量高性能 + 真实按压凹陷/拉起感）
   ========================================================================== */
var PressField = {
  active: false,
  x: 0, y: 0,
  depth: 0, targetDepth: 0,
  radius: 30,
  mode: 'press', // 'press' | 'pull'
  pullX: 0, pullY: 0,
  pops: []       // { x, y, r, amp, t, dur }
};

function triggerSkinPop(x, y, r, amp) {
  PressField.pops.push({ x: x, y: y, r: r || 28, amp: amp || 1, t: 0, dur: 0.45 });
}

function updatePressField(dt) {
  var pf = PressField;
  var h = S.holding >= 0 ? S.hairs[S.holding] : null;
  if (S.phase === 'play' && S.pointer.down) {
    pf.active = true;
    if (h && (h.type === 'hair' || (h.type === 'underhair' && h.open >= 1)) && S.tool === 'tweezer') {
      pf.mode = 'pull';
      pf.x = h.x; pf.y = h.y;
      pf.radius = 28;
      var g = hairGeom(h);
      var pullStrength = clamp(h.p * 1.15, 0.15, 1);
      pf.pullX = lerp(pf.pullX, g.gx * 5.5 * pullStrength, Math.min(1, dt * 14));
      pf.pullY = lerp(pf.pullY, g.gy * 5.5 * pullStrength, Math.min(1, dt * 14));
      pf.targetDepth = pullStrength;
    } else {
      pf.mode = 'press';
      pf.x = lerp(pf.x || S.tip.x, S.tip.x, Math.min(1, dt * 22));
      pf.y = lerp(pf.y || S.tip.y, S.tip.y, Math.min(1, dt * 22));
      pf.radius = S.tool === 'cotton' ? 32 : (S.tool === 'ring' ? 28 : 22);
      pf.targetDepth = 1;
      pf.pullX *= 0.8; pf.pullY *= 0.8;
    }
  } else {
    pf.targetDepth = 0;
    pf.pullX *= Math.max(0, 1 - dt * 12);
    pf.pullY *= Math.max(0, 1 - dt * 12);
  }
  pf.depth += (pf.targetDepth - pf.depth) * Math.min(1, dt * 16);
  if (pf.depth < 0.01 && pf.targetDepth === 0) {
    pf.active = false; pf.depth = 0;
  }
  for (var i = pf.pops.length - 1; i >= 0; i--) {
    pf.pops[i].t += dt;
    if (pf.pops[i].t >= pf.pops[i].dur) pf.pops.splice(i, 1);
  }
}

function drawSkinDeformation() {
  var pf = PressField;
  // 按压凹陷或拔毛皮丘
  if (pf.depth > 0.02) {
    var x = pf.x, y = pf.y, R = pf.radius, d = pf.depth;
    ctx.save();
    if (pf.mode === 'press') {
      // 1) 柔和的按压皮肤泛红（四周充血）
      var flush = ctx.createRadialGradient(x, y, R * 0.15, x, y, R * 1.55);
      flush.addColorStop(0, 'rgba(210,112,92,' + (0.18 * d).toFixed(3) + ')');
      flush.addColorStop(0.62, 'rgba(210,112,92,' + (0.07 * d).toFixed(3) + ')');
      flush.addColorStop(1, 'rgba(210,112,92,0)');
      ctx.fillStyle = flush;
      ctx.beginPath(); ctx.arc(x, y, R * 1.55, 0, Math.PI * 2); ctx.fill();

      // 2) 粉刺环下压瞬间的皮肤凹陷发白压痕环（真实受力失血泛白！）
      ctx.strokeStyle = 'rgba(255,244,234,' + (0.34 * d).toFixed(3) + ')';
      ctx.lineWidth = Math.max(2.5, R * 0.22);
      ctx.beginPath(); ctx.arc(x, y, R * 0.72, 0, Math.PI * 2); ctx.stroke();

      // 3) 凹陷槽内阴影
      var sh = ctx.createRadialGradient(x - R * 0.15, y - R * 0.15, R * 0.12, x, y, R * 0.96);
      sh.addColorStop(0, 'rgba(126,68,48,' + (0.26 * d).toFixed(3) + ')');
      sh.addColorStop(0.55, 'rgba(145,84,62,' + (0.12 * d).toFixed(3) + ')');
      sh.addColorStop(1, 'rgba(145,84,62,0)');
      ctx.fillStyle = sh;
      ctx.beginPath(); ctx.arc(x, y, R * 0.96, 0, Math.PI * 2); ctx.fill();

      // 4) 环心微微鼓起的皮肉高光（挤出张力感）
      var mound = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, R * 0.48);
      mound.addColorStop(0, 'rgba(255,246,236,' + (0.32 * d).toFixed(3) + ')');
      mound.addColorStop(1, 'rgba(255,246,236,0)');
      ctx.fillStyle = mound;
      ctx.beginPath(); ctx.arc(x, y, R * 0.48, 0, Math.PI * 2); ctx.fill();
    } else {
      // 拔毛/拔大黑头时毛孔口被拉起的「3D 弹性小帐篷」
      var px = pf.pullX * 1.45, py = pf.pullY * 1.45;
      var plen = Math.hypot(px, py) || 1;
      var nx = -py / plen, ny = px / plen;
      var baseW = R * 0.56;
      var tx = x + px, ty = y + py;

      // 小帐篷皮肤锥体（受光面柔亮 + 背光面柔暗）
      var coneG = ctx.createLinearGradient(x - nx * baseW, y - ny * baseW, x + nx * baseW, y + ny * baseW);
      coneG.addColorStop(0, 'rgba(255,242,228,' + (0.34 * d).toFixed(3) + ')');
      coneG.addColorStop(0.5, 'rgba(232,170,144,' + (0.24 * d).toFixed(3) + ')');
      coneG.addColorStop(1, 'rgba(138,76,56,' + (0.22 * d).toFixed(3) + ')');
      ctx.fillStyle = coneG;
      ctx.beginPath();
      ctx.moveTo(x - nx * baseW, y - ny * baseW);
      ctx.quadraticCurveTo(x + px * 0.45 - nx * baseW * 0.35, y + py * 0.45 - ny * baseW * 0.35, tx, ty);
      ctx.quadraticCurveTo(x + px * 0.45 + nx * baseW * 0.35, y + py * 0.45 + ny * baseW * 0.35, x + nx * baseW, y + ny * baseW);
      ctx.closePath();
      ctx.fill();

      // 帐篷顶端张力微亮光斑
      var tent = ctx.createRadialGradient(tx - 2, ty - 2, 1, tx, ty, R * 0.72);
      tent.addColorStop(0, 'rgba(255,246,236,' + (0.36 * d).toFixed(3) + ')');
      tent.addColorStop(1, 'rgba(232,162,138,0)');
      ctx.fillStyle = tent;
      ctx.beginPath(); ctx.arc(tx, ty, R * 0.72, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // 收敛精华液晕开的水膜高光扩散圈
  if (S.serumFilms && S.serumFilms.length) {
    ctx.save();
    for (var fi = 0; fi < S.serumFilms.length; fi++) {
      var sf = S.serumFilms[fi];
      var a = clamp(sf.life, 0, 1);
      var rg = ctx.createRadialGradient(sf.x, sf.y, sf.r * 0.2, sf.x, sf.y, sf.r);
      rg.addColorStop(0, 'rgba(205,255,244,' + (0.10 * a).toFixed(3) + ')');
      rg.addColorStop(0.72, 'rgba(165,245,228,' + (0.24 * a).toFixed(3) + ')');
      rg.addColorStop(1, 'rgba(165,245,228,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(sf.x, sf.y, sf.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(235,255,250,' + (0.42 * a).toFixed(3) + ')';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(sf.x, sf.y, sf.r * 0.88, -0.9, 0.5); ctx.stroke();
    }
    ctx.restore();
  }

  // 弹出/拔出后的 Q 弹皮肤回弹涟漪
  for (var i = 0; i < pf.pops.length; i++) {
    var p = pf.pops[i];
    var prog = p.t / p.dur;
    var wave = Math.sin(prog * Math.PI * 2.5) * Math.exp(-prog * 3.5);
    var r = p.r * (0.7 + prog * 0.9);
    var a = Math.abs(wave) * 0.22 * p.amp;
    if (a < 0.01) continue;
    ctx.save();
    ctx.strokeStyle = wave > 0
      ? ('rgba(255,246,236,' + a.toFixed(3) + ')')
      : ('rgba(155,92,70,' + (a * 0.85).toFixed(3) + ')');
    ctx.lineWidth = 3.5 * (1 - prog * 0.5);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/* ============================================================================
   5. 高质感离屏皮肤与人脸部位渲染器（每关只烘焙一次，60fps 零卡顿）
   ========================================================================== */
var skinCanvas = document.createElement('canvas');
var skinCleanCanvas = document.createElement('canvas'); // 洗完后更水润透亮的版本

function buildSkinForLevel(L) {
  var area = (L && L.area) || 'cheek';
  skinCanvas.width = Math.round(W * DPR);
  skinCanvas.height = Math.round(H * DPR);
  var c = skinCanvas.getContext('2d');
  c.setTransform(DPR, 0, 0, DPR, 0, 0);

  // 1. 温暖通透的皮肤基底（带立体光影渐变）
  var base = c.createLinearGradient(0, 0, W * 0.95, H);
  base.addColorStop(0.00, '#f7d8c0');
  base.addColorStop(0.32, '#f1c7aa');
  base.addColorStop(0.70, '#e6b394');
  base.addColorStop(1.00, '#d79e7f');
  c.fillStyle = base;
  c.fillRect(0, 0, W, H);

  var rnd = mulberry32(90210 + (L ? L.id * 137 : 0));

  // 2. 皮下微血色与自然受光斑（Subsurface Scattering 感）
  for (var i = 0; i < 22; i++) {
    var x = rnd() * W, y = rnd() * H, r = 65 + rnd() * 140;
    var rg = c.createRadialGradient(x, y, 0, x, y, r);
    if (rnd() < 0.48) {
      rg.addColorStop(0, 'rgba(222,130,112,0.085)');
      rg.addColorStop(1, 'rgba(222,130,112,0)');
    } else {
      rg.addColorStop(0, 'rgba(255,244,234,0.11)');
      rg.addColorStop(1, 'rgba(255,244,234,0)');
    }
    c.fillStyle = rg;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }

  // 3. 有机皮肤微颗粒 + 皮沟微网纹（打破平面塑料感，呈现真实人体微距肤质）
  c.save();
  for (var g = 0; g < 1800; g++) {
    var gx = rnd() * W, gy = rnd() * H;
    var light = rnd() > 0.5;
    c.fillStyle = light ? 'rgba(255,246,236,0.065)' : 'rgba(154,94,72,0.055)';
    c.fillRect(gx, gy, 1.4, 1.4);
  }
  // 极细的皮肤菱形皮沟纹路（微距镜头下的真实表皮质感）
  c.strokeStyle = 'rgba(150,92,68,0.045)';
  c.lineWidth = 0.6;
  for (var m = 0; m < 140; m++) {
    var mx = rnd() * W, my = 110 + rnd() * (H - 170);
    var mlen = 16 + rnd() * 26;
    var mang = (m % 2 === 0 ? 0.52 : -0.58) + (rnd() - 0.5) * 0.25;
    c.beginPath();
    c.moveTo(mx, my);
    c.quadraticCurveTo(mx + Math.cos(mang) * mlen * 0.5, my + Math.sin(mang) * mlen * 0.5 + 1.5,
      mx + Math.cos(mang) * mlen, my + Math.sin(mang) * mlen);
    c.stroke();
  }
  c.restore();

  // 4. 人脸局部解剖光影（更真实可辨的五官结构）
  drawAnatomyBackdrop(c, area, rnd);

  // 4.5 真实自然肤质瑕疵：浅痘坑（3D凹凸光影）与极淡陈年痘印（让皮肤像真人而不是假人）
  var spots = L ? L.targets : [];
  function farFromTargets(x, y, minD) {
    for (var si = 0; si < spots.length; si++) {
      if (Math.hypot(x - spots[si].x, y - spots[si].y) < minD) return false;
    }
    return true;
  }
  var scarCount = (area === 'chin' || area === 'cheek' || area === 'wing' || area === 'mouth') ? 16 : 9;
  c.save();
  for (var sc = 0; sc < scarCount; sc++) {
    var sx = 28 + rnd() * (W - 56), sy = 155 + rnd() * (H - 270);
    if (!farFromTargets(sx, sy, 32)) continue;
    var sr = 3.2 + rnd() * 5.8;
    var srot = rnd() * Math.PI;
    c.save();
    c.translate(sx, sy);
    c.rotate(srot);
    // 左上内壁凹陷暗影（左上主光源下的真实3D痘坑）
    var pitSh = c.createRadialGradient(-sr * 0.22, -sr * 0.22, 0.5, 0, 0, sr);
    pitSh.addColorStop(0, 'rgba(132,76,56,0.22)');
    pitSh.addColorStop(0.62, 'rgba(154,94,72,0.10)');
    pitSh.addColorStop(1, 'rgba(154,94,72,0)');
    c.fillStyle = pitSh;
    c.beginPath(); c.ellipse(0, 0, sr, sr * 0.78, 0, 0, Math.PI * 2); c.fill();
    // 右下坑沿反光高光（立体凹陷感的关键！）
    c.strokeStyle = 'rgba(255,244,234,0.26)';
    c.lineWidth = 1.1;
    c.beginPath(); c.ellipse(0, 0, sr * 0.85, sr * 0.68, 0, 0.2, Math.PI * 0.85); c.stroke();
    c.restore();
  }
  // 淡陈年红褐痘印（轻微自然肤色不均）
  for (var pm = 0; pm < 8; pm++) {
    var pmx = 34 + rnd() * (W - 68), pmy = 165 + rnd() * (H - 280);
    if (!farFromTargets(pmx, pmy, 34)) continue;
    var pmr = 6 + rnd() * 9;
    var pmg = c.createRadialGradient(pmx, pmy, 1, pmx, pmy, pmr);
    pmg.addColorStop(0, 'rgba(182,102,88,0.13)');
    pmg.addColorStop(0.6, 'rgba(182,102,88,0.05)');
    pmg.addColorStop(1, 'rgba(182,102,88,0)');
    c.fillStyle = pmg;
    c.beginPath(); c.arc(pmx, pmy, pmr, 0, Math.PI * 2); c.fill();
  }
  c.restore();

  // 5. 多尺度真实感 3D 毛孔点阵（鼻翼/T区更明显，带微小内阴影与下缘反光）
  var poreDensity = (area === 'nose' || area === 'wing') ? 40 : 24;
  var cell = Math.sqrt(10000 / poreDensity);
  for (var px0 = 0; px0 < W; px0 += cell) {
    for (var py0 = 0; py0 < H; py0 += cell) {
      var px = px0 + rnd() * cell, py = py0 + rnd() * cell;
      if (py < 95) continue;
      if (!farFromTargets(px, py, 22)) continue;
      var big = (area === 'nose' || area === 'wing') && rnd() < 0.22;
      var pr = big ? (1.4 + rnd() * 1.1) : (0.65 + rnd() * 0.9);
      var pa = big ? (0.18 + rnd() * 0.12) : ((area === 'nose' || area === 'wing') ? (0.10 + rnd() * 0.11) : (0.065 + rnd() * 0.08));
      c.fillStyle = 'rgba(142,86,64,' + pa.toFixed(3) + ')';
      c.beginPath(); c.arc(px, py, pr, 0, Math.PI * 2); c.fill();
      if (big || rnd() < 0.42) {
        c.fillStyle = 'rgba(255,246,238,' + (pa * 0.85).toFixed(3) + ')';
        c.beginPath(); c.arc(px + pr * 0.45, py + pr * 0.48, pr * 0.52, 0, Math.PI * 2); c.fill();
      }
    }
  }

  // 6. 极细腻的天然浅色汗毛（侧光反光感）
  c.save();
  c.lineCap = 'round';
  for (var f = 0; f < 130; f++) {
    var fx = 16 + rnd() * (W - 32), fy = 120 + rnd() * (H - 220);
    var flen = 5 + rnd() * 5;
    var fang = -Math.PI * 0.38 + (rnd() - 0.5) * 0.5;
    c.strokeStyle = 'rgba(182,130,104,' + (0.08 + rnd() * 0.07).toFixed(3) + ')';
    c.lineWidth = 0.55;
    c.beginPath();
    c.moveTo(fx, fy);
    c.quadraticCurveTo(fx + Math.cos(fang) * flen * 0.5 + 1.5, fy + Math.sin(fang) * flen * 0.5,
      fx + Math.cos(fang) * flen, fy + Math.sin(fang) * flen);
    c.stroke();
  }
  c.restore();

  // 7. 柔和微距暗角（营造专业美容灯焦点感）
  c.save();
  c.translate(W * 0.5, H * 0.48);
  c.scale(W * 0.55, H * 0.55);
  var vg = c.createRadialGradient(0, 0, 0.35, 0, 0, 1.35);
  vg.addColorStop(0, 'rgba(92,48,34,0)');
  vg.addColorStop(0.7, 'rgba(92,48,34,0.06)');
  vg.addColorStop(1, 'rgba(62,30,20,0.22)');
  c.fillStyle = vg;
  c.fillRect(-1.5, -1.5, 3, 3);
  c.restore();

  // 8. 生成“洗净水润版”离屏皮肤（更清透提亮 + 柔和水光）
  skinCleanCanvas.width = skinCanvas.width;
  skinCleanCanvas.height = skinCanvas.height;
  var cc = skinCleanCanvas.getContext('2d');
  cc.setTransform(DPR, 0, 0, DPR, 0, 0);
  cc.drawImage(skinCanvas, 0, 0, W, H);
  // 提亮通透水润光
  cc.save();
  cc.globalCompositeOperation = 'screen';
  var glow = cc.createRadialGradient(W * 0.45, H * 0.42, 20, W * 0.5, H * 0.46, W * 0.9);
  glow.addColorStop(0, 'rgba(255,244,235,0.22)');
  glow.addColorStop(0.6, 'rgba(255,232,218,0.10)');
  glow.addColorStop(1, 'rgba(255,220,200,0)');
  cc.fillStyle = glow;
  cc.fillRect(0, 0, W, H);
  cc.restore();
}

function drawAnatomyBackdrop(c, area, rnd) {
  c.save();
  if (area === 'brow') {
    // 眉骨柔和受光高光
    var browHi = c.createRadialGradient(200, 390, 15, 200, 390, 190);
    browHi.addColorStop(0, 'rgba(255,246,238,0.26)');
    browHi.addColorStop(1, 'rgba(255,246,238,0)');
    c.fillStyle = browHi;
    c.beginPath(); c.arc(200, 390, 190, 0, Math.PI * 2); c.fill();

    // 下方眼窝柔影
    var lidSh = c.createRadialGradient(195, 760, 30, 195, 740, 270);
    lidSh.addColorStop(0, 'rgba(156,96,76,0.20)');
    lidSh.addColorStop(0.6, 'rgba(156,96,76,0.07)');
    lidSh.addColorStop(1, 'rgba(156,96,76,0)');
    c.fillStyle = lidSh;
    c.beginPath(); c.arc(195, 740, 270, 0, Math.PI * 2); c.fill();

    // 自然羽化眉形底影（弧度更优美，眉尾柔和收细）
    c.save();
    c.beginPath();
    c.moveTo(-24, 308);
    c.bezierCurveTo(95, 240, 235, 234, 378, 302);
    c.bezierCurveTo(385, 314, 362, 326, 336, 318);
    c.bezierCurveTo(220, 272, 95, 278, -24, 338);
    c.closePath();
    var bg = c.createLinearGradient(0, 235, 0, 335);
    bg.addColorStop(0, 'rgba(72,48,38,0.22)');
    bg.addColorStop(0.5, 'rgba(64,42,32,0.28)');
    bg.addColorStop(1, 'rgba(72,48,38,0.02)');
    c.fillStyle = bg;
    c.filter = 'blur(10px)';
    c.fill();
    c.filter = 'none';

    // 柔和羽化眉丝（眉头略向上、眉峰平顺、眉尾收细）
    c.lineCap = 'round';
    for (var i = 0; i < 190; i++) {
      var t = rnd();
      var bx = -12 + t * 380;
      var archY = 296 - Math.sin(Math.pow(t, 0.88) * Math.PI * 0.94) * 38 + (rnd() - 0.5) * (28 * (1 - t * 0.45));
      var blen = (18 + rnd() * 18) * (1 - t * 0.25);
      var bang = -0.52 + t * 0.88 + (rnd() - 0.5) * 0.14;
      var edgeFade = Math.sin(clamp(t, 0.02, 0.98) * Math.PI);
      var alpha = (0.14 + rnd() * 0.22) * (0.45 + 0.55 * edgeFade);
      c.strokeStyle = 'rgba(54,36,28,' + alpha.toFixed(3) + ')';
      c.lineWidth = (0.85 + rnd() * 0.95) * (1 - t * 0.25);
      c.beginPath();
      c.moveTo(bx, archY);
      c.quadraticCurveTo(bx + Math.cos(bang) * blen * 0.5, archY + Math.sin(bang) * blen * 0.5 - 2,
        bx + Math.cos(bang) * blen, archY + Math.sin(bang) * blen);
      c.stroke();
    }
    c.restore();
  } else if (area === 'nose') {
    // 全屏无缝鼻梁高光（椭圆径向渐变，彻底无横向接缝）
    c.save();
    c.translate(195, 390);
    c.scale(0.32, 1.35);
    var bridgeHi = c.createRadialGradient(0, 0, 10, 0, 0, 260);
    bridgeHi.addColorStop(0, 'rgba(255,248,240,0.34)');
    bridgeHi.addColorStop(0.55, 'rgba(255,242,232,0.12)');
    bridgeHi.addColorStop(1, 'rgba(255,242,232,0)');
    c.fillStyle = bridgeHi;
    c.beginPath(); c.arc(0, 0, 260, 0, Math.PI * 2); c.fill();
    c.restore();

    // 两侧鼻梁立体侧影（同样用椭圆径向渐变无缝过渡）
    var sides = [52, 338];
    for (var s = 0; s < sides.length; s++) {
      c.save();
      c.translate(sides[s], 430);
      c.scale(0.55, 1.45);
      var sideSh = c.createRadialGradient(0, 0, 15, 0, 0, 210);
      sideSh.addColorStop(0, 'rgba(148,88,66,0.22)');
      sideSh.addColorStop(0.65, 'rgba(148,88,66,0.08)');
      sideSh.addColorStop(1, 'rgba(148,88,66,0)');
      c.fillStyle = sideSh;
      c.beginPath(); c.arc(0, 0, 210, 0, Math.PI * 2); c.fill();
      c.restore();
    }

    // 鼻尖饱满圆润高光
    var tipHi = c.createRadialGradient(195, 515, 12, 195, 515, 120);
    tipHi.addColorStop(0, 'rgba(255,250,242,0.36)');
    tipHi.addColorStop(0.55, 'rgba(255,242,230,0.12)');
    tipHi.addColorStop(1, 'rgba(255,242,230,0)');
    c.fillStyle = tipHi;
    c.beginPath(); c.arc(195, 515, 120, 0, Math.PI * 2); c.fill();

    // 柔和鼻翼沟与鼻头下缘微影 + 逼真鼻孔弧形暗影
    c.filter = 'blur(14px)';
    c.strokeStyle = 'rgba(136,76,56,0.28)';
    c.lineWidth = 14;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(62, 445); c.quadraticCurveTo(34, 550, 86, 650);
    c.moveTo(328, 445); c.quadraticCurveTo(356, 550, 304, 650);
    c.stroke();
    c.strokeStyle = 'rgba(120,64,46,0.24)';
    c.lineWidth = 18;
    c.beginPath();
    c.moveTo(114, 682); c.quadraticCurveTo(195, 718, 276, 682);
    c.stroke();
    // 底部左右鼻孔弧影（一眼认出“这是真实的鼻尖特写”）
    c.fillStyle = 'rgba(72,36,26,0.44)';
    c.beginPath(); c.ellipse(122, 694, 34, 15, -0.24, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(268, 694, 34, 15, 0.24, 0, Math.PI * 2); c.fill();
    c.filter = 'none';
  } else if (area === 'chin') {
    // 顶部逼真的自然下唇（饱满唇肉 + 柔和唇线 + 细微竖向唇纹 + 润泽唇光）
    c.save();
    c.filter = 'blur(5px)';
    var lipFill = c.createLinearGradient(0, 125, 0, 268);
    lipFill.addColorStop(0, 'rgba(176,84,78,0.62)');
    lipFill.addColorStop(0.55, 'rgba(206,108,100,0.52)');
    lipFill.addColorStop(0.9, 'rgba(214,124,114,0.22)');
    lipFill.addColorStop(1, 'rgba(214,124,114,0)');
    c.fillStyle = lipFill;
    c.beginPath();
    c.moveTo(30, 140);
    c.bezierCurveTo(95, 255, 295, 255, 360, 140);
    c.lineTo(360, 95); c.lineTo(30, 95);
    c.closePath();
    c.fill();
    c.filter = 'none';

    // 唇中微润高光 + 极细自然竖向唇纹
    var lipHi = c.createRadialGradient(195, 206, 6, 195, 206, 72);
    lipHi.addColorStop(0, 'rgba(255,234,228,0.34)');
    lipHi.addColorStop(1, 'rgba(255,234,228,0)');
    c.fillStyle = lipHi;
    c.beginPath(); c.ellipse(195, 206, 72, 22, 0, 0, Math.PI * 2); c.fill();

    c.strokeStyle = 'rgba(136,58,54,0.14)';
    c.lineWidth = 0.9;
    for (var lv = -5; lv <= 5; lv++) {
      var lx = 195 + lv * 22;
      c.beginPath();
      c.moveTo(lx, 172);
      c.quadraticCurveTo(lx + lv * 1.5, 204, lx + lv * 0.8, 232);
      c.stroke();
    }
    c.restore();

    // 颏唇沟立体凹影
    c.save();
    c.translate(195, 306);
    c.scale(1.55, 0.30);
    var creaseG = c.createRadialGradient(0, 0, 8, 0, 0, 108);
    creaseG.addColorStop(0, 'rgba(138,78,58,0.28)');
    creaseG.addColorStop(0.65, 'rgba(148,88,68,0.09)');
    creaseG.addColorStop(1, 'rgba(148,88,68,0)');
    c.fillStyle = creaseG;
    c.beginPath(); c.arc(0, 0, 108, 0, Math.PI * 2); c.fill();
    c.restore();

    // 下巴圆润高光
    var chinHi = c.createRadialGradient(195, 510, 20, 195, 510, 175);
    chinHi.addColorStop(0, 'rgba(255,246,238,0.28)');
    chinHi.addColorStop(1, 'rgba(255,246,238,0)');
    c.fillStyle = chinHi;
    c.beginPath(); c.arc(195, 510, 175, 0, Math.PI * 2); c.fill();
  } else if (area === 'mouth') {
    // 左上侧嘴角轮廓 + 法令纹柔影 + 胡茬区略微冷调质感
    c.filter = 'blur(10px)';
    c.fillStyle = 'rgba(198,104,96,0.34)';
    c.beginPath();
    c.moveTo(-10, 220);
    c.quadraticCurveTo(120, 240, 165, 302);
    c.quadraticCurveTo(105, 345, -10, 365);
    c.closePath();
    c.fill();

    c.strokeStyle = 'rgba(142,84,64,0.22)';
    c.lineWidth = 14;
    c.beginPath();
    c.moveTo(158, 298);
    c.quadraticCurveTo(220, 365, 248, 445);
    c.stroke();
    c.filter = 'none';

    // 极淡的青灰胡茬区底调
    var stubG = c.createRadialGradient(195, 500, 20, 195, 500, 180);
    stubG.addColorStop(0, 'rgba(128,112,110,0.08)');
    stubG.addColorStop(1, 'rgba(128,112,110,0)');
    c.fillStyle = stubG;
    c.beginPath(); c.arc(195, 500, 180, 0, Math.PI * 2); c.fill();
  } else if (area === 'wing') {
    // 鼻翼沟斜向弧线 + 饱满脸颊侧光
    c.filter = 'blur(11px)';
    c.strokeStyle = 'rgba(140,80,60,0.28)';
    c.lineWidth = 18;
    c.beginPath();
    c.moveTo(45, 230);
    c.quadraticCurveTo(145, 420, 330, 620);
    c.stroke();
    c.filter = 'none';

    var cheekHi = c.createRadialGradient(275, 390, 20, 275, 390, 165);
    cheekHi.addColorStop(0, 'rgba(255,246,238,0.26)');
    cheekHi.addColorStop(1, 'rgba(255,246,238,0)');
    c.fillStyle = cheekHi;
    c.beginPath(); c.arc(275, 390, 165, 0, Math.PI * 2); c.fill();
  } else if (area === 'eye') {
    // 眼周特写：上方柔和闭眼下睫毛弧线 + 饱满卧蚕高光 + 细腻眼下肌理
    c.filter = 'blur(8px)';
    c.strokeStyle = 'rgba(116,70,56,0.34)';
    c.lineWidth = 10;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(28, 226);
    c.quadraticCurveTo(195, 294, 362, 224);
    c.stroke();
    c.filter = 'none';

    // 极细柔和下睫毛微丝（营造一眼可辨的“眼下特写”代入感）
    c.strokeStyle = 'rgba(64,42,34,0.22)';
    c.lineWidth = 0.9;
    c.lineCap = 'round';
    for (var ei = 0; ei < 34; ei++) {
      var et = ei / 33;
      var ex = 42 + et * 306;
      var ey = 232 + Math.sin(et * Math.PI) * 34;
      var eang = Math.PI * 0.5 + (et - 0.5) * 0.65;
      var elen = 7 + Math.sin(et * Math.PI) * 5;
      c.beginPath();
      c.moveTo(ex, ey);
      c.lineTo(ex + Math.cos(eang) * elen, ey + Math.sin(eang) * elen);
      c.stroke();
    }

    // 卧蚕柔光高光带
    c.save();
    c.translate(195, 314);
    c.scale(1.65, 0.36);
    var aegyo = c.createRadialGradient(0, 0, 10, 0, 0, 105);
    aegyo.addColorStop(0, 'rgba(255,248,240,0.34)');
    aegyo.addColorStop(0.65, 'rgba(255,242,232,0.12)');
    aegyo.addColorStop(1, 'rgba(255,242,232,0)');
    c.fillStyle = aegyo;
    c.beginPath(); c.arc(0, 0, 105, 0, Math.PI * 2); c.fill();
    c.restore();

    // 柔和泪沟过渡影
    c.save();
    c.translate(195, 368);
    c.scale(1.7, 0.25);
    var tear = c.createRadialGradient(0, 0, 10, 0, 0, 115);
    tear.addColorStop(0, 'rgba(154,96,78,0.16)');
    tear.addColorStop(1, 'rgba(154,96,78,0)');
    c.fillStyle = tear;
    c.beginPath(); c.arc(0, 0, 115, 0, Math.PI * 2); c.fill();
    c.restore();
  } else if (area === 'ear') {
    // 耳廓边缘特写：左侧柔和耳轮软骨 C 形弧影 + 耳后沟立体阴影
    c.filter = 'blur(14px)';
    c.strokeStyle = 'rgba(136,78,58,0.34)';
    c.lineWidth = 22;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(46, 200);
    c.bezierCurveTo(106, 330, 110, 510, 42, 665);
    c.stroke();
    c.filter = 'none';

    // 耳轮缘暖光高光
    c.filter = 'blur(10px)';
    c.strokeStyle = 'rgba(255,246,236,0.28)';
    c.lineWidth = 14;
    c.beginPath();
    c.moveTo(22, 210);
    c.bezierCurveTo(76, 335, 80, 505, 18, 655);
    c.stroke();
    c.filter = 'none';

    var neckHi = c.createRadialGradient(255, 450, 20, 255, 450, 190);
    neckHi.addColorStop(0, 'rgba(255,246,236,0.22)');
    neckHi.addColorStop(1, 'rgba(255,246,236,0)');
    c.fillStyle = neckHi;
    c.beginPath(); c.arc(255, 450, 190, 0, Math.PI * 2); c.fill();
  } else {
    // 约会前全脸精护：温暖面颊高光 + 柔美腮红过渡
    var blush = c.createRadialGradient(265, 440, 25, 265, 440, 210);
    blush.addColorStop(0, 'rgba(232,142,126,0.16)');
    blush.addColorStop(0.6, 'rgba(232,142,126,0.06)');
    blush.addColorStop(1, 'rgba(232,142,126,0)');
    c.fillStyle = blush;
    c.beginPath(); c.arc(265, 440, 210, 0, Math.PI * 2); c.fill();

    var goldHi = c.createRadialGradient(135, 355, 15, 135, 355, 175);
    goldHi.addColorStop(0, 'rgba(255,248,238,0.28)');
    goldHi.addColorStop(1, 'rgba(255,248,238,0)');
    c.fillStyle = goldHi;
    c.beginPath(); c.arc(135, 355, 175, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

/* ============================================================================
   6. 患处几何、工具判定与物理交互
   ========================================================================== */
function toolFor(h) {
  if (h.type === 'hair') return 'tweezer';
  if (h.type === 'pore_cluster') return 'strip';
  if (h.type === 'sebum_patch') return 'scrubber';
  if (h.type === 'blackhead') return (h.fused && !h.soft) ? 'steam' : 'ring';
  if (h.type === 'giant_blackhead') return h.soft ? 'tweezer' : 'steam';
  if (h.type === 'underhair') return (h.open >= 1) ? 'tweezer' : 'pick';
  if (h.type === 'milia') return (h.open >= 1) ? 'ring' : 'pick';
  if (h.type === 'dryskin') return h.soft ? 'tweezer' : 'steam';
  if (h.type === 'pimple' && h.state === 'mature') {
    return (h.pimpleStage === 'wipe') ? 'cotton' : 'ring';
  }
  return 'cotton';
}

function isToolValidFor(tool, h) {
  var need = toolFor(h);
  if (tool === need) return true;
  // 温热喷雾与温润棉签都可用于术前软化，方便玩家自由选择
  if (need === 'steam' && tool === 'cotton') return true;
  return false;
}

function forceFor(h) {
  return h.force || curLevel().force || { low: 16, high: 210 };
}

function hairGeom(h) {
  var rad = h.ang * Math.PI / 180;
  var gx = Math.cos(rad), gy = Math.sin(rad);
  var nx = -gy, ny = gx;
  var exposed;
  if (h.type === 'underhair') {
    // 刚刺破皮肤时只探出很小一截毛尖头（~8.5px），用镊子慢慢往外夹才越拉越长
    var ext = clamp((h.p - 0.40) / 0.60, 0, 1);
    exposed = 8.5 + (h.hidden || 105) * ext;
  } else {
    exposed = h.len + (h.hidden || 90) * h.p;
  }

  // 自然柔软弧度 + 弹性回弹微晃
  var natBend = ((h.bend || 0.08) * 1.9 + (h.sway || 0) * 0.25) * exposed;
  var shake = h.shake ? Math.sin(S.t * 58) * h.shake * 4.5 : 0;
  var restTipX = h.x + gx * exposed + nx * (natBend * 0.65 + shake);
  var restTipY = h.y + gy * exposed + ny * (natBend * 0.65 + shake);

  var tipX = restTipX, tipY = restTipY;
  // 被镊子夹住时，柔软毛干会真实跟着镊子尖端弯折、摆动，不再像一根直直的硬棍！
  if (h.held && S.tool === 'tweezer') {
    var tx = S.tip.x - h.x, ty = S.tip.y - h.y;
    var td = Math.hypot(tx, ty);
    if (td > 2) {
      // 允许毛干顺着镊子弯曲，但保持真实长度约束（拉松时会自然弯拱，拉紧时才会顺直）
      var maxLen = Math.max(exposed, 14);
      var clampedD = Math.min(td, maxLen * 1.04);
      var tgtX = h.x + (tx / td) * clampedD;
      var tgtY = h.y + (ty / td) * clampedD;
      if (h._fx === undefined) { h._fx = restTipX; h._fy = restTipY; }
      h._fx = lerp(h._fx, tgtX, 0.36);
      h._fy = lerp(h._fy, tgtY, 0.36);
      tipX = h._fx; tipY = h._fy;
    }
  } else if (h._fx !== undefined) {
    h._fx = lerp(h._fx, restTipX, 0.22);
    h._fy = lerp(h._fy, restTipY, 0.22);
    tipX = h._fx; tipY = h._fy;
    if (Math.hypot(h._fx - restTipX, h._fy - restTipY) < 0.4) {
      h._fx = h._fy = undefined;
    }
  }

  // 计算柔软三次贝塞尔控制点：根部顺毛囊长势伸出，中段柔和弯折过渡到毛尖
  var chordX = tipX - h.x, chordY = tipY - h.y;
  var chordLen = Math.hypot(chordX, chordY) || 1;
  var slack = clamp(1 - chordLen / Math.max(exposed, 12), 0, 0.75);
  var arch = natBend * (0.55 + slack * 1.4) + (h.tug || 0) * 0.45;
  var c1x = h.x + gx * exposed * 0.38 + nx * (arch * 0.35);
  var c1y = h.y + gy * exposed * 0.38 + ny * (arch * 0.35);
  var c2x = h.x + chordX * 0.68 + nx * (arch * 0.85);
  var c2y = h.y + chordY * 0.68 + ny * (arch * 0.85);
  var ctrlX = (c1x + c2x) * 0.5;
  var ctrlY = (c1y + c2y) * 0.5;

  return {
    gx: gx, gy: gy, nx: nx, ny: ny, exposed: exposed,
    tipX: tipX, tipY: tipY, ctrlX: ctrlX, ctrlY: ctrlY,
    c1x: c1x, c1y: c1y, c2x: c2x, c2y: c2y
  };
}

function distToTarget(h, px, py) {
  if (h.type === 'hair') {
    var g = hairGeom(h);
    return Math.min(
      distToSegment(px, py, h.x, h.y, g.ctrlX, g.ctrlY),
      distToSegment(px, py, g.ctrlX, g.ctrlY, g.tipX, g.tipY)
    );
  }
  if (h.type === 'underhair') {
    if (h.open >= 1) {
      var g2 = hairGeom(h);
      return Math.min(
        Math.hypot(px - h.x, py - h.y),
        distToSegment(px, py, h.x, h.y, g2.tipX, g2.tipY)
      );
    }
    var hl = h.len * 0.55;
    return distToSegment(px, py, h.x - h.gx * hl, h.y - h.gy * hl, h.x + h.gx * hl, h.y + h.gy * hl);
  }
  return Math.hypot(px - h.x, py - h.y);
}

function targetRadius(h) {
  if (h.type === 'hair') return Math.max(18, h.width * 1.1 + GRAB_PAD);
  if (h.type === 'underhair') return 22 + GRAB_PAD * 0.5;
  return (h.size || 10) + GRAB_PAD + 6;
}

function tryGrab(px, py) {
  var best = -1, bestD = 1e9;
  for (var i = 0; i < S.hairs.length; i++) {
    var h = S.hairs[i];
    if (h.done) continue;
    var d = distToTarget(h, px, py);
    if (d <= targetRadius(h) && d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function spawnFloat(x, y, text, color) {
  S.floats.push({ x: x, y: y, text: text, color: color || '#fff8ee', life: 1, vy: -34 });
}

function spawnSparkles(x, y, count) {
  for (var i = 0; i < (count || 6); i++) {
    var a = Math.random() * Math.PI * 2;
    var dist = 8 + Math.random() * 24;
    S.sparkles.push({
      x: x + Math.cos(a) * dist,
      y: y + Math.sin(a) * dist,
      r: 2.5 + Math.random() * 3.5,
      life: 1,
      speed: 1.4 + Math.random() * 0.8
    });
  }
}

function spawnParticles(x, y, n, color, speed) {
  for (var i = 0; i < n; i++) {
    var a = Math.random() * Math.PI * 2;
    var sp = (speed || 65) * (0.4 + Math.random() * 0.9);
    S.particles.push({
      x: x, y: y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 35,
      r: 1.8 + Math.random() * 2.8,
      color: color,
      life: 1
    });
  }
}

function buildCoilPoints(style, x, y, gx, gy) {
  var nx = -gy, ny = gx;
  var pts = [];
  var N = 28;
  for (var i = 0; i <= N; i++) {
    var t = i / N;
    var lx = 0, ly = 0;
    if (style === 'spiral') {
      // 蚊香卷曲姿势：从外圈向内盘旋 1.85 圈
      var ang = t * Math.PI * 3.7;
      var rad = lerp(16, 2.2, t);
      lx = Math.cos(ang) * rad - 4;
      ly = Math.sin(ang) * rad;
    } else if (style === 'loop') {
      // 回勾套索姿势：先向前探出再优雅绕一个大圈回折
      var a = t * Math.PI * 2.15 - 0.6;
      lx = Math.cos(a) * (14 - t * 3) - 6 * (1 - t);
      ly = Math.sin(a) * (11 + t * 2);
    } else {
      // S 形蛇行皮下卷曲
      lx = lerp(-18, 16, t);
      ly = Math.sin(t * Math.PI * 2.4) * 10.5;
    }
    pts.push({ x: x + gx * lx + nx * ly, y: y + gy * lx + ny * ly });
  }
  return pts;
}

function buildClusterDots(type, x, y, r, seed) {
  var rnd = mulberry32(seed || 777);
  var n = type === 'pore_cluster' ? 16 : 18;
  var out = [];
  for (var i = 0; i < n; i++) {
    var a = rnd() * Math.PI * 2;
    var rad = Math.sqrt(rnd()) * r * 0.88;
    out.push({
      dx: Math.cos(a) * rad * (type === 'pore_cluster' ? 1.15 : 1.25),
      dy: Math.sin(a) * rad * 0.65,
      r: type === 'pore_cluster' ? (1.8 + rnd() * 1.6) : (1.5 + rnd() * 1.4),
      clean: 0
    });
  }
  return out;
}

function captureSnapshot(targetCanvas, includeBlemishes) {
  targetCanvas.width = Math.round(W * DPR);
  targetCanvas.height = Math.round(H * DPR);
  var sc = targetCanvas.getContext('2d');
  sc.setTransform(DPR, 0, 0, DPR, 0, 0);
  sc.drawImage(includeBlemishes ? skinCanvas : skinCleanCanvas, 0, 0, W, H);
  if (includeBlemishes) {
    var prevCtx = ctx;
    ctx = sc;
    drawBlemishes();
    ctx = prevCtx;
  }
}

function resetLevel(li) {
  S.level = clamp(li || 0, 0, LEVELS.length - 1);
  var L = curLevel();
  S.tool = L.tool;
  S.trayScroll = 0;
  S.trayTargetScroll = 0;
  scrollTrayToTool(L.tool);
  S.pulseTool = null;
  S.pulseT = 0;
  S.repairBonus = 0;
  S.compareSplit = 0.5;
  S.draggingCompare = false;
  S.holding = -1;
  S.hovered = -1;
  S.slips = 0; S.reverses = 0; S.rough = 0; S.wrong = 0;
  S.chips = 0; S.pokes = 0; S.plucks = 0;
  S.particles = []; S.flying = []; S.floats = []; S.sparkles = [];
  S.trophies = []; S.serumFilms = []; S.scrubberPile = 0;
  S.wash = null; S.washDone = false;
  S.result = null; S.resultT = 0; S.endAt = 0;
  S.shakeAmt = 0;
  S.firstActionDone = false;

  S.hairs = L.targets.map(function (t, ti) {
    var rad = (t.ang !== undefined ? t.ang : -90) * Math.PI / 180;
    var gx = t.gx !== undefined ? t.gx : Math.cos(rad);
    var gy = t.gy !== undefined ? t.gy : Math.sin(rad);
    var coilStyle = t.coilStyle || 'spiral';
    return {
      type: t.type, id: t.id, state: t.state || '',
      x: t.x, y: t.y,
      ang: t.ang !== undefined ? t.ang : -90,
      gx: gx, gy: gy,
      len: t.len || 30,
      hidden: t.hidden || 90,
      need: t.need || L.need || t.hidden || 85,
      width: t.width || 4.5,
      size: t.size || 9,
      bend: t.bend || 0,
      grade: t.grade || '',
      fused: t.fused ? 1 : 0,
      soft: t.soft ? 1 : 0,
      softPx: 0,
      open: t.open ? 1 : 0,
      openPx: 0,
      coilStyle: coilStyle,
      coilPts: t.type === 'underhair' ? buildCoilPoints(coilStyle, t.x, t.y, gx, gy) : null,
      clusterDots: (t.type === 'pore_cluster' || t.type === 'sebum_patch') ? buildClusterDots(t.type, t.x, t.y, t.size || 38, L.id * 97 + ti * 31) : null,
      dragTrail: [],
      pimpleStage: (t.type === 'pimple' && t.state === 'mature') ? 'burst' : '',
      splatter: [],
      wipePx: 0,
      rootPx: 0,
      repaired: 0,
      force: t.force || null,
      p: 0, done: false, doneT: 0,
      held: false, hover: 0,
      tug: 0, shake: 0, red: 0,
      v: 0, overStreak: false, revAcc: 0,
      wrongNotified: false, lastTickStep: 0
    };
  });

  buildSkinForLevel(L);
  captureSnapshot(beforeCanvas, true);
  if (S.hairs.length) {
    S.tip.x = S.hairs[0].x + 28;
    S.tip.y = S.hairs[0].y + 22;
    S.pointer.x = S.tip.x + HANDLE_DX;
    S.pointer.y = S.tip.y + HANDLE_DY;
    S.pointer.seen = true;
  }
  setBfReaction('calm', L.introLine, 4.0);
}

function getLiveComfort() {
  return clamp(100 - S.rough * 7 - S.wrong * 5 - S.reverses * 5 - (S.wash ? S.wash.over * 5 : 0) + (S.washDone ? 6 : 0) + S.repairBonus * 4, 40, 100);
}

function completeTarget(idx) {
  var h = S.hairs[idx];
  if (h.done) return;
  h.done = true;
  h.doneT = 0;
  h.held = false;
  h.p = 1;
  h._lx = h._ly = undefined;
  S.holding = -1;
  S.plucks++;
  S.shakeAmt = 3.2;

  var intact = (h.damage || 0) < 1;
  h.intact = intact;
  if (intact) {
    savePerfectTrophy(h.type);
    Audio.blissHum();
  } else {
    Audio.grunt();
  }
  S.trophies.push({
    type: h.type,
    state: h.state || '',
    coilStyle: h.coilStyle || 'spiral',
    grade: h.grade || '',
    size: h.size || 10,
    intact: intact
  });
  if (intact) {
    spawnFloat(h.x, h.y - 46, '✨ 完美完整！', '#ffe89e');
  } else {
    spawnFloat(h.x, h.y - 46, '💔 动作太猛，扯断了…', '#ffad96');
  }

  if (h.type === 'blackhead') {
    Audio.pop();
    triggerSkinPop(h.x, h.y, 26, 1.0);
    spawnParticles(h.x, h.y, 9, '#f3dfba', 75);
    spawnSparkles(h.x, h.y, 6);
    spawnFloat(h.x, h.y - 24, h.fused ? '彻底清出！' : '清爽！', '#fff6e5');
    S.flying.push({ kind: 'plug', x: h.x, y: h.y, vx: (Math.random() - 0.5) * 60, vy: -115, r: h.size * 0.55, rot: 0, life: 1 });
    setBfReaction('happy', h.fused ? '哇，那么大一颗出来了！' : '鼻子上瞬间轻松了～', 2.4);
  } else if (h.type === 'pimple') {
    if (h.state === 'mature') {
      Audio.pop();
      triggerSkinPop(h.x, h.y, 30, 1.0);
      spawnParticles(h.x, h.y, 10, '#fff2d2', 78);
      spawnSparkles(h.x, h.y, 8);
      spawnFloat(h.x, h.y - 26, '痘根彻底清出！', '#fff6e0');
      S.flying.push({ kind: 'root', x: h.x, y: h.y, vx: (Math.random() - 0.5) * 55, vy: -125, r: 5.5, rot: 0, life: 1 });
      setBfReaction('happy', '连深层痘根都挤出来了！彻底平复好爽～', 2.8);
    } else {
      Audio.soothe();
      triggerSkinPop(h.x, h.y, 28, 0.8);
      spawnParticles(h.x, h.y, 10, '#d8f6ee', 60);
      spawnSparkles(h.x, h.y, 7);
      spawnFloat(h.x, h.y - 24, '舒缓退红', '#e8fff7');
      setBfReaction('happy', '冰冰凉凉的，完全不痛啦！', 2.4);
    }
  } else if (h.type === 'giant_blackhead') {
    Audio.pop();
    S.shakeAmt = 4.4;
    triggerSkinPop(h.x, h.y, 34, 1.2);
    spawnParticles(h.x, h.y, 14, '#ecd2a0', 95);
    spawnSparkles(h.x, h.y, 9);
    spawnFloat(h.x, h.y - 28, '整根拔塞！好深好爽', '#fff3cf');
    S.flying.push({ kind: 'giant_plug', x: h.x, y: h.y, vx: (Math.random() - 0.5) * 55, vy: -135, r: h.size * 0.62, rot: 0, life: 1 });
    setBfReaction('happy', '天哪！陈年大黑头整根拔出来了，毛孔瞬间会呼吸了！', 3.0);
  } else if (h.type === 'milia') {
    Audio.pop();
    triggerSkinPop(h.x, h.y, 24, 0.95);
    spawnParticles(h.x, h.y, 8, '#ffffff', 75);
    spawnSparkles(h.x, h.y, 7);
    spawnFloat(h.x, h.y - 26, '脂肪粒啵地弹出！', '#ffffff');
    S.flying.push({ kind: 'pearl', x: h.x, y: h.y, vx: (Math.random() - 0.5) * 65, vy: -145, r: 4.8, rot: 0, life: 1 });
    setBfReaction('happy', '整颗小白珠完整弹出来啦！眼下光滑好多～', 2.8);
  } else if (h.type === 'pore_cluster') {
    Audio.pop();
    S.shakeAmt = 3.8;
    triggerSkinPop(h.x, h.y, 40, 1.0);
    spawnParticles(h.x, h.y, 14, '#fff4e0', 85);
    spawnSparkles(h.x, h.y, 10);
    spawnFloat(h.x, h.y - 28, '整排黑头全粘下来啦！', '#fff6e0');
    setBfReaction('happy', '哇！撕起来那一下太爽了，鼻梁瞬间细腻发光！', 3.0);
  } else if (h.type === 'sebum_patch') {
    Audio.soothe();
    triggerSkinPop(h.x, h.y, 36, 0.8);
    spawnParticles(h.x, h.y, 12, '#e4fff8', 75);
    spawnSparkles(h.x, h.y, 9);
    spawnFloat(h.x, h.y - 28, '表层油脂全铲净！', '#e8fff7');
    setBfReaction('happy', '微震动麻麻的，表层白头油脂一下全干净啦！', 2.8);
  } else if (h.type === 'dryskin') {
    Audio.pluck();
    triggerSkinPop(h.x, h.y, 26, 0.75);
    spawnParticles(h.x, h.y, 8, '#ffefe2', 58);
    spawnSparkles(h.x, h.y, 7);
    spawnFloat(h.x, h.y - 26, '整片死皮撕净！', '#fff6ec');
    S.flying.push({ kind: 'flake', x: h.x, y: h.y, vx: h.gx * 55, vy: -85, r: h.size * 0.6, rot: 0, life: 1 });
    setBfReaction('happy', '一整片干皮丝滑撕下来了，底下的皮肤好嫩～', 2.8);
  } else {
    Audio.pluck();
    var g = hairGeom(h);
    triggerSkinPop(h.x, h.y, 24, 0.9);
    spawnParticles(h.x, h.y, 7, '#ffe8d2', 65);
    spawnSparkles(h.x, h.y, 5);
    spawnFloat(h.x, h.y - 24, '连根拔起！', '#fff6e5');
    S.flying.push({
      kind: 'hair', x: h.x, y: h.y,
      gx: g.gx, gy: g.gy, len: Math.min(72, h.len + 26), width: h.width,
      vx: g.gx * 70, vy: g.gy * 70 - 55, rot: 0, life: 1
    });
    setBfReaction('happy', '干脆利落！好解压～', 2.3);
  }

  // 检查是否全部完成
  var allDone = S.hairs.every(function (item) { return item.done; });
  if (allDone) {
    S.endAt = S.t + 0.95;
    setBfReaction('bliss', '都处理干净了，最后帮我洗把脸吧！', 3.5);
  }
}

/* ---------------------------------------------------------------- 指针交互 */
var FORCE_TOUCH = /[?&]touch=1/.test(location.search || '');
function toLogical(e) {
  var r = cv.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) / r.width * W,
    y: (e.clientY - r.top) / r.height * H,
    type: FORCE_TOUCH ? 'touch' : (e.pointerType || 'mouse')
  };
}

function updateTip(p) {
  S.pointer.x = p.x; S.pointer.y = p.y; S.pointer.type = p.type;
  if (p.type === 'touch') {
    var dx = (S.phase === 'wash') ? 42 : HANDLE_DX;
    var dy = (S.phase === 'wash') ? 84 : HANDLE_DY;
    S.tip.x = clamp(p.x - dx, 18, W - 18);
    S.tip.y = clamp(p.y - dy, 80, H - 60);
  } else {
    S.tip.x = p.x; S.tip.y = p.y;
  }
}

function engageTarget(idx, p) {
  var h = S.hairs[idx];
  if (!h || h.done) return false;
  var needTool = toolFor(h);
  S.firstActionDone = true;

  // 如果拿错工具，温和提醒并高亮正确工具（含所属分类页签脉冲）
  if (!isToolValidFor(S.tool, h)) {
    if (S.t - (h._wrongAt || -99) > 1.2) {
      h._wrongAt = S.t;
      h.wrongNotified = true;
      S.wrong++;
      h.damage = (h.damage || 0) + 0.6;
      h.red = Math.min(1, h.red + 0.55);
      h.shake = 0.8;
      S.pulseTool = needTool;
      S.pulseT = 2.8;
      var tipMsg = '换「' + TOOLS_META[needTool].name + '」试试';
      if ((h.type === 'blackhead' && h.fused && !h.soft) || (h.type === 'giant_blackhead' && !h.soft)) {
        S.chips++;
        Audio.yelp();
        tipMsg = '先用热喷雾软化';
        setBfReaction('wince', '嘶啊！太硬了硬拔会断的，先用热喷雾软化吧！', 2.6);
      } else if (h.type === 'dryskin' && !h.soft) {
        Audio.yelp();
        tipMsg = '先用热喷雾润软';
        setBfReaction('wince', '嘶痛！太干了硬撕会扯碎流血的，先润软再撕！', 2.6);
      } else if ((h.type === 'underhair' || h.type === 'milia') && h.open < 1) {
        S.pokes++;
        Audio.grunt();
        tipMsg = '先用挑针刺破表皮';
        setBfReaction('wince', '哼…包在皮下出不来，先用挑针轻轻刺破一个小口～', 2.6);
      } else {
        Audio.grunt();
        setBfReaction('wince', '哼，用错工具啦，该换「' + TOOLS_META[needTool].name + '」哦～', 2.4);
      }
      spawnFloat(h.x, h.y - 26, tipMsg, '#ffd9b3');
    }
    return false;
  }

  h.held = true;
  h._lx = p.x; h._ly = p.y;
  h._t = performance.now();
  h.v = 0; h.overStreak = false; h.revAcc = 0;
  S.holding = idx;
  Audio.grab();
  return true;
}

function onDown(p) {
  Audio.unlock();
  updateTip(p);
  S.pointer.down = true;
  S.pointer.seen = true;

  if (S.phase === 'title') {
    if (S.showCollection) {
      if (!S.ui.collectionCard || !hitRect(p, S.ui.collectionCard) || (S.ui.collectionClose && hitRect(p, S.ui.collectionClose))) {
        Audio.tap();
        S.showCollection = false;
      }
      return;
    }
    var save = loadSave();
    if (S.ui.titleCollection && hitRect(p, S.ui.titleCollection)) {
      Audio.tap();
      S.showCollection = true;
      return;
    }
    if (hitRect(p, S.ui.titlePlay)) {
      Audio.tap();
      var nxt = getNextPlayableLevel(save);
      if (nxt >= 0) startLevel(nxt);
      else startEndlessLevel();
      return;
    }
    if (S.ui.titleEndless && hitRect(p, S.ui.titleEndless)) {
      if (isEndlessUnlocked(save)) {
        Audio.tap();
        startEndlessLevel();
      } else {
        Audio.wince();
        S.titleToast = '🔒 通关全部 8 关后解锁无尽盲盒（当前 ' + getClearedCount(save) + '/8）';
        S.titleToastT = 2.4;
      }
      return;
    }
    if (S.ui.titleAmbient && hitRect(p, S.ui.titleAmbient)) {
      Audio.toggleAmbient();
      return;
    }
    for (var i = 0; i < S.ui.titleLevels.length; i++) {
      if (hitRect(p, S.ui.titleLevels[i])) {
        var idx = S.ui.titleLevels[i].idx;
        if (isLevelUnlocked(idx, save)) {
          Audio.tap();
          startLevel(idx);
        } else {
          Audio.wince();
          S.titleToast = '🔒 请先通关第 ' + LEVELS[idx - 1].id + ' 关，再解锁本关哦～';
          S.titleToastT = 2.2;
        }
        return;
      }
    }
    return;
  }

  if (S.phase === 'result') {
    if (S.ui.compareRect && hitRect(p, S.ui.compareRect)) {
      S.draggingCompare = true;
      S.compareSplit = clamp((p.x - S.ui.compareRect.x) / S.ui.compareRect.w, 0.05, 0.95);
      return;
    }
    if (hitRect(p, S.ui.resultNext)) {
      Audio.tap();
      if (S.customLevel || S.level >= LEVELS.length - 1) startEndlessLevel();
      else startLevel(S.level + 1);
      return;
    }
    if (hitRect(p, S.ui.resultReplay)) {
      Audio.tap();
      if (S.customLevel) startEndlessLevel();
      else startLevel(S.level);
      return;
    }
    if (hitRect(p, S.ui.resultHome)) {
      Audio.tap();
      S.phase = 'title';
      return;
    }
    return;
  }

  // HUD 按钮（play & wash 共用）
  if (hitRect(p, S.ui.hudBack)) { Audio.tap(); S.phase = 'title'; return; }
  if (hitRect(p, S.ui.hudRestart)) {
    Audio.tap();
    if (S.customLevel) startEndlessLevel();
    else startLevel(S.level);
    return;
  }
  if (hitRect(p, S.ui.hudMute)) { Audio.toggleMute(); return; }

  if (S.phase === 'wash') {
    washDown(S.tip);
    return;
  }

  // 1) 一键智能换工具胶囊（点一下直接切换，彻底告别翻找工具！）
  if (S.ui.quickSwitch && hitRect(p, S.ui.quickSwitch)) {
    selectTool(S.ui.quickSwitch.tool);
    S.pointer.down = false;
    return;
  }

  // 2) 底部单层横向可滑动工具托盘
  if (S.ui.trayRect && hitRect(p, S.ui.trayRect)) {
    S.trayDragging = true;
    S.trayDragX = p.x;
    S.trayDragMoved = 0;
    S.pointer.down = false;
    return;
  }

  // 收敛修复道具（收敛精华 / 冰镇滚轮）随时可用，无需锁定未完成患处
  if (S.tool === 'serum' || S.tool === 'roller') {
    S.firstActionDone = true;
    applyRepairAt(S.tip.x, S.tip.y, 18);
    return;
  }

  // 始终用“工具尖端”去接触患处：手指握在右下方手柄处，绝不遮挡患处
  var idx = tryGrab(S.tip.x, S.tip.y);
  if (idx >= 0) engageTarget(idx, p);
}

function getTrayMaxScroll(L) {
  var n = (L && L.tools) ? L.tools.length : 0;
  var cardW = 74, gap = 8, pad = 18;
  var contentW = n * cardW + Math.max(0, n - 1) * gap + pad * 2;
  return Math.max(0, contentW - W);
}

function scrollTrayToTool(toolName) {
  var L = curLevel();
  if (!L || !L.tools) return;
  var idx = L.tools.indexOf(toolName);
  if (idx < 0) return;
  var maxS = getTrayMaxScroll(L);
  if (maxS <= 0) { S.trayTargetScroll = 0; return; }
  var cardCenter = 18 + idx * (74 + 8) + 37;
  S.trayTargetScroll = clamp(cardCenter - W * 0.5, 0, maxS);
}

function selectTool(toolName) {
  if (S.holding >= 0) release();
  S.tool = toolName;
  if (S.pulseTool === toolName) S.pulseTool = null;
  scrollTrayToTool(toolName);
  Audio.toolSwitch();
}

function applyRepairAt(x, y, strength) {
  var isSerum = S.tool === 'serum';
  if (isSerum) {
    Audio.drop();
    spawnParticles(x, y, 2, 'rgba(182,248,236,0.9)', 28);
    if (!S.serumFilms) S.serumFilms = [];
    if (S.serumFilms.length < 16) {
      S.serumFilms.push({ x: x, y: y, r: 8, maxR: 56, life: 1 });
    }
  } else {
    Audio.roll();
    if (Math.random() < 0.35) spawnParticles(x + (Math.random() - 0.5) * 18, y + (Math.random() - 0.5) * 10, 1, 'rgba(205,252,244,0.75)', 18);
  }
  var hitAny = false;
  var rad = isSerum ? 56 : 48;
  for (var i = 0; i < S.hairs.length; i++) {
    var h = S.hairs[i];
    if (Math.hypot(x - h.x, y - h.y) > rad) continue;
    if (h.red > 0.05) { h.red = Math.max(0, h.red - strength * 0.015); hitAny = true; }
    if (h.done && h.repaired < 1) {
      h.repaired = Math.min(1, h.repaired + strength * 0.014);
      hitAny = true;
      if (h.repaired >= 1 && !h._repairNotified) {
        h._repairNotified = true;
        S.repairBonus++;
        spawnSparkles(h.x, h.y, 6);
        spawnFloat(h.x, h.y - 22, isSerum ? '毛孔收敛紧致！' : '冰敷退红舒缓！', '#d8fff5');
        setBfReaction('bliss', isSerum ? '好清凉！感觉大毛孔一下子收紧了～' : '嘶——冰冰凉凉的，好舒服呀！', 2.6);
      }
    }
  }
  if (!hitAny && Math.random() < 0.06) {
    setBfReaction('bliss', isSerum ? '精华吸收得好快～' : '冰镇滚轮滑在脸上好放松～', 2.0);
  }
}

function onMove(p) {
  updateTip(p);
  S.pointer.seen = true;

  if (S.trayDragging) {
    var dtx = p.x - S.trayDragX;
    S.trayDragX = p.x;
    S.trayDragMoved += Math.abs(dtx);
    var maxS = getTrayMaxScroll(curLevel());
    S.trayTargetScroll = clamp(S.trayTargetScroll - dtx, 0, maxS);
    S.trayScroll = S.trayTargetScroll;
    return;
  }

  if (S.phase === 'result') {
    if (S.draggingCompare && S.ui.compareRect) {
      S.compareSplit = clamp((p.x - S.ui.compareRect.x) / S.ui.compareRect.w, 0.05, 0.95);
    }
    return;
  }
  if (S.phase === 'wash') {
    if (S.pointer.down) washMove(S.tip);
    return;
  }
  if (S.phase !== 'play') return;

  // 收敛精华 / 冰镇滚轮：滑动即持续收敛深毛孔与泛红
  if (S.pointer.down && (S.tool === 'serum' || S.tool === 'roller')) {
    applyRepairAt(S.tip.x, S.tip.y, 12);
    return;
  }

  // 温热喷雾：按住移动时持续喷出温润白雾粒子
  if (S.pointer.down && S.tool === 'steam') {
    Audio.steam();
    if (Math.random() < 0.65) {
      spawnParticles(S.tip.x + (Math.random() - 0.5) * 18, S.tip.y + (Math.random() - 0.5) * 14, 1, 'rgba(255,252,248,0.62)', 24);
    }
  }

  // 更新悬停状态
  S.hovered = S.holding >= 0 ? S.holding : tryGrab(S.tip.x, S.tip.y);

  // 握住手柄滑动时，工具尖端碰到患处即自动夹住/贴合，无需松手重按！
  if (S.pointer.down && S.holding < 0 && S.hovered >= 0) {
    engageTarget(S.hovered, p);
  }

  if (!S.pointer.down || S.holding < 0) return;

  var h = S.hairs[S.holding];
  var dx = p.x - (h._lx !== undefined ? h._lx : p.x);
  var dy = p.y - (h._ly !== undefined ? h._ly : p.y);
  h._lx = p.x; h._ly = p.y;
  var d = Math.hypot(dx, dy);
  if (d < 0.4) return;

  var now = performance.now();
  var dt = clamp(now - (h._t || (now - 16)), 8, 180);
  h._t = now;
  var vpath = (d / dt) * 1000;
  h.v = h.v * 0.65 + vpath * 0.35;

  var F = forceFor(h);
  if (h.v > F.high * 0.78) {
    if (!h.overStreak) {
      h.overStreak = true;
      h.damage = (h.damage || 0) + 1.0;
      h.red = Math.min(1, h.red + 0.65);
      S.rough++;
      Audio.yelp();
      setBfReaction('wince', '嘶啊！太猛了会扯断的，轻一点点！', 2.2);
      spawnFloat(h.x, h.y - 24, '太猛啦 -舒适度', '#ffb8a6');
    }
  } else if (h.v < F.high * 0.56) {
    h.overStreak = false;
  }

  // 00A) 鼻梁黑头群（两步真实撕拉体验：Step 1 贴敷压实 → Step 2 捏住下沿向上撕扯，带拔丝张力与逐排剥离感）
  if (h.type === 'pore_cluster') {
    if (!h.stripStuck) {
      h.p = Math.min(0.45, h.p + (d / 52) * 0.45);
      Audio.wipe();
      if (Math.random() < 0.35) spawnParticles(S.tip.x, S.tip.y, 1, 'rgba(255,248,238,0.65)', 24);
      if (h.p >= 0.45) {
        h.p = 0.45;
        h.stripStuck = true;
        h.peelTension = 0;
        h.peelTilt = 0;
        h.lastPeelStep = 0;
        h.held = false; S.holding = -1; S.pointer.down = false;
        S.shakeAmt = 1.6;
        if (navigator.vibrate) try { navigator.vibrate(14); } catch (e) {}
        Audio.soothe();
        spawnFloat(h.x, h.y - 38, '✓ 已贴合干透！按住下沿往上撕 ⬆', '#fff6e0');
        setBfReaction('calm', '贴得很服帖！现在捏住下沿，慢慢往上撕开～', 3.0);
      }
      return;
    }
    // Step 2: 必须向上拖拽才能撕开（真实撕扯阻力与皮肤拉扯感）
    var upPull = Math.max(0, -dy);
    if (upPull > 0.25) {
      h.p = Math.min(1, h.p + (upPull / (h.need * 1.45)) * 0.55);
      var peelNow = clamp((h.p - 0.45) / 0.55, 0, 1);
      h.peelTension = clamp(upPull * 0.14 + 0.38, 0, 1);
      h.peelTilt = clamp((h.peelTilt || 0) * 0.72 + dx * 0.04, -1, 1);
      S.shakeAmt = Math.max(S.shakeAmt, clamp(upPull * 0.12, 0.25, 1.8));
      h.red = Math.min(0.72, (h.red || 0) + upPull * 0.0035);
      Audio.peel(peelNow);
      var pStep = Math.floor(peelNow * 9);
      if (pStep > (h.lastPeelStep || 0)) {
        h.lastPeelStep = pStep;
        if (navigator.vibrate) try { navigator.vibrate(7); } catch (e) {}
        var rC = h.size || 40;
        var creaseY = h.y + rC * 0.68 - peelNow * (rC * 1.45);
        spawnParticles(h.x + (Math.random() - 0.5) * rC * 1.1, creaseY, 2, '#f0d8a8', 38);
      }
      if (h.p >= 1) completeTarget(S.holding);
    } else if (dy > 5 && h.p < 0.52 && S.t - (h._peelHintAt || -99) > 1.8) {
      h._peelHintAt = S.t;
      h.peelTension = 0.05;
      spawnFloat(h.x, h.y + 34, '捏住下沿，向上拉动撕开 ⬆', '#ffe8c2');
    }
    return;
  }

  // 00B) 表层油脂白头带（超声波铲皮机微震匀速滑过，逐颗铲净并喷出水雾）
  if (h.type === 'sebum_patch') {
    h.p = Math.min(1, h.p + d / (h.need * 1.15));
    Audio.scrub();
    if (Math.random() < 0.5) spawnParticles(S.tip.x, S.tip.y - 6, 1, 'rgba(225,252,248,0.8)', 35);
    if (h.clusterDots) {
      for (var sdi = 0; sdi < h.clusterDots.length; sdi++) {
        var dot = h.clusterDots[sdi];
        var distDot = Math.hypot(S.tip.x - (h.x + dot.dx), S.tip.y - (h.y + dot.dy));
        if (distDot < 24) dot.clean = Math.min(1, dot.clean + d / 20);
        dot.clean = Math.max(dot.clean, clamp(h.p * 1.18 - sdi * 0.02, 0, 1));
      }
    }
    S.scrubberPile = Math.min(1, (S.scrubberPile || 0) + d / 72);
    if (h.p >= 1) {
      S.scrubberPile = 0;
      spawnParticles(S.tip.x, S.tip.y - 6, 10, '#f4e6c6', 92);
      completeTarget(S.holding);
    }
    return;
  }

  // 0A) 眼周/面颊脂肪粒（挑针刺破微口 → 粉刺环轻推整颗硬白珠弹出）
  if (h.type === 'milia') {
    if (h.open < 1) {
      h.openPx += d;
      h.open = Math.min(1, h.openPx / 46);
      h.p = h.open * 0.45;
      if (Math.floor(h.open * 3) > h.lastTickStep) {
        h.lastTickStep = Math.floor(h.open * 3);
        Audio.pick();
      }
      if (h.open >= 1) {
        h.open = 1; h.p = 0.45;
        h.red = Math.min(1, h.red + 0.35);
        h.held = false; S.holding = -1; S.pointer.down = false;
        S.shakeAmt = 2.2;
        S.pulseTool = 'ring'; S.pulseT = 2.8;
        Audio.pierce();
        triggerSkinPop(h.x, h.y, 16, 0.7);
        spawnParticles(h.x, h.y, 4, '#ffffff', 42);
        spawnFloat(h.x, h.y - 24, '刺破微口！换粉刺环推出', '#ffffff');
        setBfReaction('calm', '表皮刺开一个小口啦，用粉刺环轻轻一推小白珠就会弹出来！', 2.8);
      }
      return;
    }
    h.p = Math.min(1, h.p + (d / 55) * 0.55);
    if (Math.floor(h.p * 8) > h.lastTickStep) {
      h.lastTickStep = Math.floor(h.p * 8);
      Audio.pullTick(h.p);
    }
    if (h.p >= 1) completeTarget(S.holding);
    return;
  }

  // 0B) 干裂起皮（棉签润软 → 镊子顺纹整片撕下）
  if (h.type === 'dryskin') {
    if (!h.soft) {
      h.softPx += d;
      h.p = Math.min(0.40, (h.softPx / 64) * 0.40);
      if (Math.random() < 0.28) spawnParticles(h.x + (Math.random() - 0.5) * 16, h.y + (Math.random() - 0.5) * 12, 1, 'rgba(220,250,245,0.8)', 18);
      Audio.wipe();
      if (h.softPx >= 64) {
        h.soft = 1; h.p = 0.40;
        h.held = false; S.holding = -1; S.pointer.down = false;
        S.pulseTool = 'tweezer'; S.pulseT = 2.8;
        Audio.soothe();
        spawnSparkles(h.x, h.y, 5);
        spawnFloat(h.x, h.y - 26, '已润软！换镊子整片撕下', '#e8fff7');
        setBfReaction('calm', '润软啦，现在用镊子顺着箭头轻轻整片撕下来～', 2.8);
      }
      return;
    }
    var pushD = dx * h.gx + dy * h.gy;
    var effD = pushD > 0 ? Math.max(pushD, d * 0.5) : d * 0.25;
    h.p = Math.min(1, h.p + (effD / h.need) * 0.60);
    if (Math.floor(h.p * 8) > h.lastTickStep) {
      h.lastTickStep = Math.floor(h.p * 8);
      Audio.pullTick(h.p);
    }
    if (h.p >= 1) completeTarget(S.holding);
    return;
  }

  // 0C) 陈年巨型黑头栓（棉签软化周围角质 → 镊子慢慢拔塞）
  if (h.type === 'giant_blackhead') {
    if (!h.soft) {
      h.softPx += d;
      h.p = Math.min(0.35, (h.softPx / 70) * 0.35);
      if (Math.random() < 0.25) spawnParticles(h.x + (Math.random() - 0.5) * 12, h.y - 6, 1, 'rgba(255,250,245,0.75)', 18);
      Audio.wipe();
      if (h.softPx >= 70) {
        h.soft = 1; h.p = 0.35;
        h.held = false; S.holding = -1; S.pointer.down = false;
        S.pulseTool = 'tweezer'; S.pulseT = 2.8;
        Audio.soothe();
        spawnSparkles(h.x, h.y, 6);
        spawnFloat(h.x, h.y - 26, '已软化！换镊子拔出大塞', '#fff6e0');
        setBfReaction('calm', '周围角质松软啦，换镊子夹住黑头顶慢慢往外拔塞！', 2.8);
      }
      return;
    }
    var pushG = dx * h.gx + dy * h.gy;
    var effG = pushG > 0 ? Math.max(pushG, d * 0.55) : d * 0.2;
    h.p = Math.min(1, h.p + (effG / h.need) * 0.65);
    if (Math.floor(h.p * 10) > h.lastTickStep) {
      h.lastTickStep = Math.floor(h.p * 10);
      Audio.pullTick(h.p);
    }
    if (h.p >= 1) completeTarget(S.holding);
    return;
  }

  // 1) 顽固黑头软化阶段（棉签轻揉）
  if (h.type === 'blackhead' && h.fused && !h.soft) {
    h.softPx += d;
    h.p = Math.min(0.35, (h.softPx / 68) * 0.35);
    if (Math.random() < 0.25) spawnParticles(h.x + (Math.random() - 0.5) * 10, h.y - 6, 1, 'rgba(255,250,245,0.7)', 18);
    Audio.pullTick(h.p * 2);
    if (h.softPx >= 68) {
      h.soft = 1;
      h.p = 0.35;
      h.held = false;
      S.holding = -1;
      S.pointer.down = false;
      S.pulseTool = 'ring';
      S.pulseT = 2.6;
      Audio.soothe();
      spawnSparkles(h.x, h.y, 5);
      spawnFloat(h.x, h.y - 26, '已软化！换粉刺环', '#e8fff5');
      setBfReaction('calm', '软下来啦，现在可以用粉刺环挤出来了～', 2.6);
    }
    return;
  }

  // 2) 皮下毛挑开阶段（挑针沿轴轻挑）
  if (h.type === 'underhair' && h.open < 1) {
    var dotU = Math.abs((dx / d) * h.gx + (dy / d) * h.gy);
    if (dotU > 0.55) {
      h.openPx += d * dotU;
      h.open = Math.min(1, h.openPx / 56);
      h.p = h.open * 0.40;
      if (Math.floor(h.open * 4) > h.lastTickStep) {
        h.lastTickStep = Math.floor(h.open * 4);
        Audio.pick();
      }
      if (h.open >= 1) {
        h.open = 1; h.p = 0.40;
        h.red = Math.min(1, h.red + 0.45);
        h.held = false;
        S.holding = -1;
        S.pointer.down = false;
        S.shakeAmt = 2.6;
        S.pulseTool = 'tweezer';
        S.pulseT = 2.8;
        Audio.pierce();
        triggerSkinPop(h.x, h.y, 18, 0.75);
        spawnParticles(h.x, h.y, 5, 'rgba(255,244,236,0.88)', 45);
        spawnFloat(h.x, h.y - 24, '刺破表皮！露出毛尖', '#ffeede');
        setBfReaction('calm', '刺破啦，冒出一点点毛尖头，换镊子慢慢夹出来～', 2.8);
      }
    }
    return;
  }

  // 3) 痘痘：成熟大痘三段式（粉刺环挤爆 → 棉签擦净爆浆 → 粉刺环挤出深层痘根）；泛红痘棉签轻敷舒缓
  if (h.type === 'pimple') {
    if (h.state === 'mature') {
      if (h.pimpleStage === 'burst') {
        h.p = Math.min(0.35, h.p + (d / 55) * 0.35);
        if (Math.floor(h.p * 12) > h.lastTickStep) {
          h.lastTickStep = Math.floor(h.p * 12);
          Audio.pullTick(h.p * 2.5);
        }
        if (h.p >= 0.35) {
          // 爆浆瞬间！生成 9 团自然的乳白爆浆液滴散落在毛孔周围
          h.pimpleStage = 'wipe';
          h.p = 0.35;
          h.wipePx = 0;
          h.splatter = [];
          for (var si = 0; si < 9; si++) {
            var sa = (si / 9) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
            var sd = 10 + Math.random() * 20;
            h.splatter.push({
              x: h.x + Math.cos(sa) * sd,
              y: h.y + Math.sin(sa) * sd,
              rx: 3.4 + Math.random() * 4.4,
              ry: 2.6 + Math.random() * 3.4,
              rot: Math.random() * Math.PI,
              clean: 0
            });
          }
          h.held = false;
          S.holding = -1;
          S.pointer.down = false;
          S.shakeAmt = 4.6;
          S.pulseTool = 'cotton';
          S.pulseT = 3.0;
          Audio.burst();
          triggerSkinPop(h.x, h.y, 34, 1.15);
          spawnParticles(h.x, h.y, 16, '#fff3d6', 110);
          spawnFloat(h.x, h.y - 28, '爆浆啦！用棉签擦净', '#fff3cf');
          setBfReaction('happy', '哇！爆出来了！快拿棉签帮我擦干净～', 3.0);
        }
        return;
      }
      if (h.pimpleStage === 'wipe') {
        h.wipePx += d;
        var wipeRatio = clamp(h.wipePx / 95, 0, 1);
        h.p = 0.35 + wipeRatio * 0.35;
        // 逐个擦掉周围爆浆液滴（棉签经过的液滴优先消失）
        for (var wi = 0; wi < h.splatter.length; wi++) {
          var sp = h.splatter[wi];
          var distSp = Math.hypot(S.tip.x - sp.x, S.tip.y - sp.y);
          if (distSp < 26) sp.clean = Math.min(1, sp.clean + d / 26);
          sp.clean = Math.max(sp.clean, clamp(wipeRatio * 1.18 - wi * 0.04, 0, 1));
        }
        Audio.wipe();
        if (Math.random() < 0.25) spawnParticles(S.tip.x, S.tip.y, 1, 'rgba(255,250,240,0.75)', 18);
        if (wipeRatio >= 1) {
          h.pimpleStage = 'root';
          h.p = 0.70;
          h.rootPx = 0;
          h.splatter = [];
          h.held = false;
          S.holding = -1;
          S.pointer.down = false;
          S.pulseTool = 'ring';
          S.pulseT = 3.0;
          Audio.soothe();
          spawnSparkles(h.x, h.y, 6);
          spawnFloat(h.x, h.y - 28, '擦净啦！换粉刺环挤痘根', '#e8fff5');
          setBfReaction('calm', '擦干净啦，里面还有颗硬痘根，换粉刺环挤出来吧！', 3.0);
        }
        return;
      }
      // root 阶段：粉刺环把深层紧实痘根顶出
      h.rootPx += d;
      h.p = Math.min(1, 0.70 + (h.rootPx / 65) * 0.30);
      if (Math.floor(h.p * 14) > h.lastTickStep) {
        h.lastTickStep = Math.floor(h.p * 14);
        Audio.pullTick(h.p);
      }
      if (h.p >= 1) completeTarget(S.holding);
      return;
    }

    // 泛红敏感痘：棉签轻敷舒缓
    h.p = Math.min(1, h.p + d / h.need);
    if (Math.random() < 0.22) {
      spawnParticles(h.x + (Math.random() - 0.5) * 14, h.y + (Math.random() - 0.5) * 14, 1, 'rgba(186,244,230,0.85)', 22);
    }
    if (Math.floor(h.p * 5) > h.lastTickStep) {
      h.lastTickStep = Math.floor(h.p * 5);
      Audio.pullTick(h.p);
    }
    if (h.p >= 1) completeTarget(S.holding);
    return;
  }

  // 4) 方向性清理：拔毛 / 挤黑头 / 已挑开的皮下卷曲毛
  var gx, gy;
  if (h.type === 'hair' || h.type === 'underhair') {
    var g = hairGeom(h); gx = g.gx; gy = g.gy;
  } else {
    gx = h.gx; gy = h.gy;
  }
  var ux = dx / d, uy = dy / d;
  var align = ux * gx + uy * gy;
  var aMin = curLevel().alignMin || ALIGN_MIN;

  // 拉歪弯曲反馈
  if (h.type === 'hair' || h.type === 'underhair') {
    var perp = -dx * gy + dy * gx;
    if (align <= aMin) h.tug = clamp((h.tug || 0) + perp * 0.55, -15, 15);
    else h.tug *= 0.72;
  }

  // 反向拉
  if ((h.type === 'hair' || h.type === 'underhair') && align < REVERSE_DOT && d >= 6 && (S.t * 1000 - (h._revAt || -9999)) > REVERSE_COOLDOWN) {
    h._revAt = S.t * 1000;
    S.reverses++;
    h.damage = (h.damage || 0) + 0.7;
    h.p = Math.max(h.type === 'underhair' ? 0.4 : 0, h.p - REVERSE_PENALTY);
    h.shake = 0.9;
    Audio.grunt();
    setBfReaction('wince', '哼…逆着毛流拉好痛，顺着箭头慢慢拉哦！', 2.2);
    return;
  }

  var push = dx * gx + dy * gy;
  // 黑头容忍任意轻微挤压/上推，让手势更自然不死板
  var eff = 0;
  if (h.type === 'blackhead') {
    eff = align > 0.25 ? Math.max(push, d * 0.65) : d * 0.35;
  } else if (align > aMin && push > 0) {
    eff = push;
  }

  if (eff > 0) {
    h.p = Math.min(1, h.p + eff / h.need);
    // 皮下卷毛抽出时记录丝滑拖拽轨迹，带来超解压的滑动拖尾感
    if (h.type === 'underhair' && h.open >= 1) {
      var gh = hairGeom(h);
      h.dragTrail.push({ x: gh.tipX, y: gh.tipY, life: 1 });
      if (h.dragTrail.length > 26) h.dragTrail.shift();
      if (Math.random() < 0.28) spawnParticles(h.x, h.y, 1, 'rgba(255,244,232,0.75)', 24);
    }
    if (Math.floor(h.p * 6) > h.lastTickStep) {
      h.lastTickStep = Math.floor(h.p * 6);
      Audio.pullTick(h.p);
    }
    if (h.p >= 1) completeTarget(S.holding);
  }
}

function release() {
  if (S.trayDragging) {
    S.trayDragging = false;
    if (S.trayDragMoved < 10) {
      for (var k = 0; k < S.ui.trayBtns.length; k++) {
        if (hitRect(S.pointer, S.ui.trayBtns[k])) {
          selectTool(S.ui.trayBtns[k].tool);
          break;
        }
      }
    }
    return;
  }
  S.pointer.down = false;
  S.draggingCompare = false;
  if (S.wash) { S.wash._lx = S.wash._ly = undefined; S.wash.fast = false; }
  if (S.holding < 0) return;
  var h = S.hairs[S.holding];
  h.held = false;
  h._lx = h._ly = undefined;
  h.overStreak = false;
  S.holding = -1;

  if (!h.done && h.type === 'hair' && h.p < SLIP_BELOW && h.p > 0.02) {
    h.p = 0;
    h.shake = 0.75;
    S.slips++;
    Audio.slip();
  }
}

/* ============================================================================
   7. 沉浸式洁面 + 拍干阶段（可见油光层 + 丰盈绵密泡沫 + 水润提亮）
   ========================================================================== */
var WASH_COLS = 13, WASH_ROWS = 22;

function startWash() {
  var total = WASH_COLS * WASH_ROWS;
  var maskCv = document.createElement('canvas');
  maskCv.width = W; maskCv.height = H;
  var mctx = maskCv.getContext('2d');
  // 初始绘制一层淡淡的洁面乳/油光待清洁雾层（让玩家一眼看出哪里还没洗）
  mctx.fillStyle = 'rgba(218, 178, 146, 0.28)';
  mctx.fillRect(0, 0, W, H);

  S.wash = {
    cells: new Uint8Array(total),
    total: total,
    hit: 0,
    cov: 0,
    need: 0.78,
    over: 0,
    fast: false,
    bubbles: [],
    maskCv: maskCv,
    mctx: mctx,
    dry: false,
    dryT: 0,
    done: false,
    t: 0
  };
  S.phase = 'wash';
  S.holding = -1;
  S.endAt = 0;
  setBfReaction('bliss', '涂上洁面乳啦，画圈帮我把脸揉洗干净～', 3.6);
  Audio.tap();
}

function washMark(x, y, speed) {
  var w = S.wash; if (!w || w.dry) return;
  var R = 42;
  var cw = W / WASH_COLS, ch = H / WASH_ROWS;
  var c0 = clamp(Math.floor((x - R) / cw), 0, WASH_COLS - 1);
  var c1 = clamp(Math.floor((x + R) / cw), 0, WASH_COLS - 1);
  var r0 = clamp(Math.floor((y - R) / ch), 0, WASH_ROWS - 1);
  var r1 = clamp(Math.floor((y + R) / ch), 0, WASH_ROWS - 1);

  for (var r = r0; r <= r1; r++) {
    for (var c = c0; c <= c1; c++) {
      var idx = r * WASH_COLS + c;
      if (w.cells[idx]) continue;
      var cx = (c + 0.5) * cw, cy = (r + 0.5) * ch;
      // 忽略最顶部 HUD 区域，不让玩家去搓顶栏
      if (cy < 115) { w.cells[idx] = 1; w.hit++; continue; }
      if (Math.hypot(cx - x, cy - y) <= R) {
        w.cells[idx] = 1;
        w.hit++;
      }
    }
  }

  // 在洁面蒙版上擦出洁净水润区
  w.mctx.save();
  w.mctx.globalCompositeOperation = 'destination-out';
  var g = w.mctx.createRadialGradient(x, y, R * 0.25, x, y, R * 1.15);
  g.addColorStop(0, 'rgba(0,0,0,0.85)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  w.mctx.fillStyle = g;
  w.mctx.beginPath(); w.mctx.arc(x, y, R * 1.15, 0, Math.PI * 2); w.mctx.fill();
  w.mctx.restore();

  // 生成丰盈柔和的绵密泡沫
  var count = 2 + (Math.random() < 0.65 ? 2 : 0);
  for (var i = 0; i < count; i++) {
    var ang = Math.random() * Math.PI * 2;
    var dist = Math.random() * 28;
    w.bubbles.push({
      x: x + Math.cos(ang) * dist,
      y: y + Math.sin(ang) * dist,
      r: 3.5 + Math.random() * 7.5,
      a: 0.32 + Math.random() * 0.34,
      life: 2.2 + Math.random() * 1.2,
      maxLife: 3.4,
      vx: (Math.random() - 0.5) * 8,
      vy: -4 - Math.random() * 8
    });
  }
  if (w.bubbles.length > 260) w.bubbles.splice(0, w.bubbles.length - 260);

  w.cov = w.hit / w.total;
  Audio.foam(clamp((speed || 200) / 800, 0, 1));

  if (w.cov >= w.need && !w.dry) {
    w.dry = true;
    w.dryT = 0;
    Audio.patDry();
    setBfReaction('bliss', '洗得真舒服，皮肤水润润的！', 3.0);
    spawnSparkles(W * 0.5, H * 0.45, 14);
  }
}

function washDown(p) {
  var w = S.wash; if (!w) return;
  w._lx = p.x; w._ly = p.y; w._t = performance.now(); w.fast = false;
  washMark(p.x, p.y, 180);
}

function washMove(p) {
  var w = S.wash; if (!w || w.dry) return;
  var now = performance.now();
  var dt = clamp(now - (w._t || (now - 16)), 8, 120);
  w._t = now;
  var dx = p.x - (w._lx !== undefined ? w._lx : p.x);
  var dy = p.y - (w._ly !== undefined ? w._ly : p.y);
  var dist = Math.hypot(dx, dy);
  var spd = (dist / dt) * 1000;
  // 合理宽松的速度上限（真实 dt 计算），只有非常暴力乱甩才提醒
  if (spd > 1550 && !w.fast) {
    w.fast = true; w.over++;
    Audio.wince();
    setBfReaction('wince', '哈哈轻点揉，泡沫要飞进眼睛啦！', 2.0);
  } else if (spd < 900) {
    w.fast = false;
  }
  w._lx = p.x; w._ly = p.y;
  if (dist > 2) washMark(p.x, p.y, spd);
}

function updateWash(dt) {
  var w = S.wash; if (!w) return;
  w.t += dt;
  for (var i = w.bubbles.length - 1; i >= 0; i--) {
    var b = w.bubbles[i];
    b.life -= dt * (w.dry ? 2.8 : 1);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.life <= 0) w.bubbles.splice(i, 1);
  }
  if (w.dry) {
    w.dryT += dt;
    if (w.dryT >= 1.15 && !w.done) {
      w.done = true;
      S.washDone = true;
      finishToResult();
    }
  }
}

/* ============================================================================
   8. 结算评分
   ========================================================================== */
function finishToResult() {
  captureSnapshot(afterCanvas, false);
  var totalT = (S.trophies && S.trophies.length) ? S.trophies.length : 1;
  var intactCnt = 0;
  for (var ti = 0; ti < (S.trophies ? S.trophies.length : 0); ti++) {
    if (S.trophies[ti].intact !== false) intactCnt++;
  }
  var intactPct = S.trophies && S.trophies.length ? Math.round((intactCnt / totalT) * 100) : 100;
  var comfort = getLiveComfort();
  var mood = clamp(Math.round(intactPct * 0.40 + comfort * 0.60), 50, 100);
  var stars = mood >= 90 ? 3 : (mood >= 74 ? 2 : 1);

  var reaction = stars === 3
    ? '「手法太温柔了！每颗都完整清出还不痛，照镜子整张脸都在发光～」'
    : (stars === 2
      ? '「清理得很干净！中间有一两下有点酸爽，下次再轻一点就能拿满分啦～」'
      : '「嘶…刚才有几下扯得有点痛、还扯断了，下次一定要温柔一点哦！」');

  S.result = { clean: intactPct, comfort: comfort, mood: mood, stars: stars, intactCnt: intactCnt, totalCnt: totalT, reaction: reaction };
  S.resultT = 0;
  S.compareSplit = 0.5;
  S.phase = 'result';
  saveProgress(curLevel().id, stars, mood);
  Audio.complete();
}

function startLevel(idx) {
  S.customLevel = null;
  resetLevel(idx);
  S.phase = 'play';
}

function buildEndlessLevel() {
  var areas = [
    { area: 'nose',  areaTag: '鼻梁特写', name: '鼻尖急诊客' },
    { area: 'chin',  areaTag: '下巴特写', name: '熬夜爆痘客' },
    { area: 'wing',  areaTag: '鼻翼特写', name: '卷毛顽固客' },
    { area: 'mouth', areaTag: '嘴角特写', name: '出油起皮客' },
    { area: 'eye',   areaTag: '眼下特写', name: '眼周精护客' },
    { area: 'ear',   areaTag: '耳廓特写', name: '耳后藏污客' },
    { area: 'cheek', areaTag: '面颊特写', name: '约会急救客' }
  ];
  var pickArea = areas[Math.floor(Math.random() * areas.length)];
  var count = 5 + Math.floor(Math.random() * 3); // 5..7 处随机组合
  var pool = [
    'hair', 'underhair', 'giant_blackhead', 'blackhead',
    'pimple_mature', 'pimple_inflamed', 'milia', 'dryskin',
    'pore_cluster', 'sebum_patch'
  ];
  var slots = [
    { x: 126, y: 344 }, { x: 264, y: 356 },
    { x: 194, y: 422 }, { x: 124, y: 492 },
    { x: 266, y: 498 }, { x: 186, y: 576 },
    { x: 260, y: 604 }
  ];
  // 洗牌位置确保不重叠
  for (var si = slots.length - 1; si > 0; si--) {
    var sj = Math.floor(Math.random() * (si + 1));
    var tmp = slots[si]; slots[si] = slots[sj]; slots[sj] = tmp;
  }

  var targets = [];
  var toolSet = {};
  var hasCluster = false, hasSebum = false;
  var coils = ['spiral', 'loop', 'swave'];

  for (var i = 0; i < count; i++) {
    var kind = pool[Math.floor(Math.random() * pool.length)];
    if (kind === 'pore_cluster' && hasCluster) kind = 'giant_blackhead';
    if (kind === 'sebum_patch' && hasSebum) kind = 'pimple_mature';
    var pos = slots[i];
    var jx = pos.x + (Math.random() - 0.5) * 18;
    var jy = pos.y + (Math.random() - 0.5) * 18;

    if (kind === 'pore_cluster') {
      hasCluster = true;
      targets.push({ type: 'pore_cluster', id: 'epc' + i, x: jx, y: jy, ang: -90, size: 36, grade: '黑头群', need: 82 });
      toolSet.strip = true;
    } else if (kind === 'sebum_patch') {
      hasSebum = true;
      targets.push({ type: 'sebum_patch', id: 'esp' + i, x: jx, y: jy, ang: 0, size: 36, grade: '油脂白头带', need: 84 });
      toolSet.scrubber = true;
    } else if (kind === 'underhair') {
      var cs = coils[Math.floor(Math.random() * coils.length)];
      targets.push({ type: 'underhair', id: 'eu' + i, coilStyle: cs, x: jx, y: jy, ang: -26, gx: 0.899, gy: -0.438, len: 28, hidden: 104, need: 98, width: 3.3, grade: '皮下卷毛', open: 0 });
      toolSet.pick = true; toolSet.tweezer = true;
    } else if (kind === 'giant_blackhead') {
      targets.push({ type: 'giant_blackhead', id: 'eg' + i, x: jx, y: jy, ang: -84, size: 13.4, soft: 0, need: 90, grade: '陈年黑头栓' });
      toolSet.steam = true; toolSet.tweezer = true;
    } else if (kind === 'blackhead') {
      targets.push({ type: 'blackhead', id: 'eb' + i, x: jx, y: jy, ang: -86, size: 11.2, fused: 1, soft: 0, need: 75, grade: '顽固黑头' });
      toolSet.steam = true; toolSet.ring = true;
    } else if (kind === 'pimple_mature') {
      targets.push({ type: 'pimple', id: 'ep' + i, state: 'mature', x: jx, y: jy, size: 14, grade: '成熟爆浆痘' });
      toolSet.ring = true; toolSet.cotton = true;
    } else if (kind === 'pimple_inflamed') {
      targets.push({ type: 'pimple', id: 'ei' + i, state: 'inflamed', x: jx, y: jy, size: 13, grade: '泛红敏感痘' });
      toolSet.cotton = true;
    } else if (kind === 'milia') {
      targets.push({ type: 'milia', id: 'em' + i, x: jx, y: jy, size: 8.6, open: 0, grade: '脂肪粒' });
      toolSet.pick = true; toolSet.ring = true;
    } else if (kind === 'dryskin') {
      targets.push({ type: 'dryskin', id: 'ed' + i, x: jx, y: jy, ang: -65, size: 21, soft: 0, need: 80, grade: '干裂起皮' });
      toolSet.steam = true; toolSet.tweezer = true;
    } else {
      targets.push({ type: 'hair', id: 'eh' + i, x: jx, y: jy, ang: -82 + (Math.random() - 0.5) * 26, len: 40, hidden: 92, width: 4.8, grade: '顽固杂毛', bend: (Math.random() - 0.5) * 0.16 });
      toolSet.tweezer = true;
    }
  }

  toolSet.serum = true;
  toolSet.roller = true;
  var order = ['steam', 'cotton', 'strip', 'scrubber', 'pick', 'ring', 'tweezer', 'serum', 'roller'];
  var tools = order.filter(function (k) { return !!toolSet[k]; });
  var lines = [
    '医生救命！今天皮肤状态好乱，全拜托你温柔护理啦～',
    '听说你手法超解压！今天带了一堆棘手问题来找你～',
    '临时要拍写真啦，拜托帮我把这几处一次清理干净！'
  ];

  return {
    id: 'endless',
    name: pickArea.name,
    area: pickArea.area,
    areaTag: pickArea.areaTag,
    verb: '护理',
    tool: tools[0],
    tools: tools,
    introLine: lines[Math.floor(Math.random() * lines.length)],
    hint: '左右滑动工具栏或点「一键切换」，全部清理后记得精华收尾',
    need: 82,
    force: { low: 15, high: 205 },
    targets: targets
  };
}

function startEndlessLevel() {
  S.customLevel = buildEndlessLevel();
  resetLevel(LEVELS.length - 1);
  S.phase = 'play';
}

/* ============================================================================
   9. 患处精细渲染（有机质感 + 实时进度形变 + 就地引导）
   ========================================================================== */
function drawBlemishes() {
  for (var i = 0; i < S.hairs.length; i++) {
    var h = S.hairs[i];
    if (h.type === 'blackhead') drawBlackhead(h);
    else if (h.type === 'giant_blackhead') drawGiantBlackhead(h);
    else if (h.type === 'pore_cluster') drawPoreCluster(h);
    else if (h.type === 'sebum_patch') drawSebumPatch(h);
    else if (h.type === 'pimple') drawPimple(h);
    else if (h.type === 'underhair') drawUnderhair(h);
    else if (h.type === 'milia') drawMilia(h);
    else if (h.type === 'dryskin') drawDryskin(h);
    else drawHair(h);

    // 悬停或按住时的就地进度环 & 方向引导箭头（眼不离手）
    if (!h.done && (h.held || h.hover > 0.15)) {
      drawInWorldGuide(h);
    }
  }
}

function drawPoreCluster(h) {
  ctx.save();
  var dots = h.clusterDots || [];
  var r = h.size || 40;
  var applyP = clamp(h.p / 0.45, 0, 1);
  var peelP = h.p > 0.45 ? clamp((h.p - 0.45) / 0.55, 0, 1) : 0;

  if (h.done) {
    // 撕净后毛孔瞬间细腻透亮（微弱收缩毛孔点）
    var fade = Math.max(0.15, 1 - h.doneT * 0.4 - (h.repaired || 0) * 0.6);
    for (var di = 0; di < dots.length; di++) {
      ctx.fillStyle = 'rgba(154,96,76,' + (0.24 * fade).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(h.x + dots[di].dx, h.y + dots[di].dy, dots[di].r * 0.48, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return;
  }

  // 1. 鼻梁上的密集小黑头群（随着鼻贴向上撕起，下方露出的毛孔瞬间变干净！）
  var peelLineY = h.y + r * 0.68 - peelP * (r * 1.45);
  for (var i = 0; i < dots.length; i++) {
    var d = dots[i];
    var px = h.x + d.dx, py = h.y + d.dy;
    var peeled = peelP > 0 && py > peelLineY;
    if (peeled) {
      // 刚被鼻贴拔干净的细小空毛孔
      ctx.fillStyle = 'rgba(154,96,76,0.28)';
      ctx.beginPath(); ctx.arc(px, py, d.r * 0.55, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(66,42,32,0.88)';
      ctx.beginPath(); ctx.arc(px, py, d.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,242,228,0.28)';
      ctx.beginPath(); ctx.arc(px - d.r * 0.3, py - d.r * 0.3, d.r * 0.25, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 2. 贴上去并向上翻卷撕起的哑光白鼻贴（背面密密麻麻粘着一排小黑头尖刺！）
  if (applyP > 0.04) {
    var sw = r * 2.25, sh = r * 1.15;
    var topY = h.y - sh * 0.5;
    var visBottomY = Math.min(h.y + sh * 0.5, peelLineY);
    var visH = Math.max(0, visBottomY - topY);

    var tension = h.held ? (h.peelTension || 0) : 0;
    if (!h.held && h.peelTension) h.peelTension *= 0.85;
    var tiltX = (h.peelTilt || 0) * 6 * peelP;

    ctx.save();
    ctx.globalAlpha = 0.92 * applyP;

    // 撕扯时折痕下方淡淡的皮肤拉扯泛红与阴影
    if (h.stripStuck && peelP > 0.01) {
      var pullGlow = ctx.createLinearGradient(0, visBottomY - 4, 0, visBottomY + 14);
      pullGlow.addColorStop(0, 'rgba(195,86,74,' + (0.26 + tension * 0.22).toFixed(3) + ')');
      pullGlow.addColorStop(1, 'rgba(195,86,74,0)');
      ctx.fillStyle = pullGlow;
      ctx.fillRect(h.x - sw * 0.48, visBottomY - 2, sw * 0.96, 16);
    }

    if (visH > 2) {
      ctx.fillStyle = '#faf6f0';
      ctx.strokeStyle = 'rgba(218,204,190,0.92)';
      ctx.lineWidth = 1.4;
      roundRect(ctx, h.x - sw * 0.5, topY, sw, visH, 14);
      ctx.fill(); ctx.stroke();
    }

    // 正在折痕边缘被拉出的黑头「拔丝」张力纤维（真实撕扯感！）
    if (h.stripStuck && peelP > 0.01 && peelP < 0.98) {
      for (var f = 0; f < dots.length; f++) {
        var df = dots[f];
        var fy = h.y + df.dy;
        var distCrease = fy - peelLineY;
        if (distCrease > -3 && distCrease < 14) {
          var fx = h.x + df.dx;
          var stretchAlpha = clamp(1 - Math.abs(distCrease - 5) / 10, 0.2, 0.95);
          ctx.strokeStyle = 'rgba(232,206,154,' + stretchAlpha.toFixed(3) + ')';
          ctx.lineWidth = Math.max(1.1, df.r * 0.62);
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(fx + tiltX * 0.35, visBottomY - 2 - tension * 4);
          ctx.stroke();
        }
      }
    }

    // 向上翻卷的鼻贴背面（超解压视觉：随手指微微倾斜，背面粘满一排小黑头尖刺！）
    if (peelP > 0.03) {
      var curlH = Math.min(sh * 0.92, peelP * sh * 1.02 + tension * 5);
      ctx.save();
      ctx.shadowColor = 'rgba(84,48,34,0.22)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      var backG = ctx.createLinearGradient(0, visBottomY - curlH, 0, visBottomY);
      backG.addColorStop(0, '#eee5d8');
      backG.addColorStop(1, '#f7f1e7');
      ctx.fillStyle = backG;
      ctx.strokeStyle = 'rgba(196,180,164,0.9)';
      roundRect(ctx, h.x - sw * 0.48 + tiltX, visBottomY - curlH, sw * 0.96, curlH, 12);
      ctx.fill(); ctx.stroke();
      ctx.restore();

      // 贴纸背面粘下来的黑头油脂小尖刺
      for (var k = 0; k < dots.length; k++) {
        var dk = dots[k];
        if (h.y + dk.dy <= peelLineY) continue;
        var sx = h.x + dk.dx * 0.92 + tiltX;
        var sy = visBottomY - (h.y + dk.dy - peelLineY) * 0.55;
        if (sy > visBottomY - curlH + 5 && sy < visBottomY - 3) {
          ctx.fillStyle = '#4a3226';
          ctx.beginPath(); ctx.arc(sx, sy, dk.r * 0.72, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#ead4a6';
          ctx.lineWidth = 1.35;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 5.2); ctx.stroke();
        }
      }
    }

    // Step 2 刚贴合完成时：底部翘起的呼吸撕拉耳标 + 向上动态箭头，明确引导「按住下沿往上撕」
    if (h.stripStuck && peelP < 0.14) {
      var tabPulse = 0.5 + 0.5 * Math.sin(S.t * 6.5);
      var tabY = visBottomY - 2;
      ctx.save();
      ctx.globalAlpha = 1;
      // 微微翘起的下沿折角
      ctx.fillStyle = '#fff9f0';
      ctx.strokeStyle = 'rgba(126,236,192,' + (0.65 + tabPulse * 0.35).toFixed(3) + ')';
      ctx.lineWidth = 1.8;
      roundRect(ctx, h.x - 36, tabY - 6, 72, 16, 8);
      ctx.fill(); ctx.stroke();
      // 向上引导文字与跳动箭头
      var arrowShift = Math.sin(S.t * 6.5) * 3;
      ctx.fillStyle = 'rgba(34,20,14,0.82)';
      roundRect(ctx, h.x - 52, tabY + 14 + arrowShift, 104, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#9ef5d4';
      ctx.font = '600 10.5px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⬆ 按住下沿往上撕', h.x, tabY + 25 + arrowShift);
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawSebumPatch(h) {
  ctx.save();
  var dots = h.clusterDots || [];
  var r = h.size || 40;
  if (h.done) {
    var fade = Math.max(0, 1 - h.doneT * 0.5);
    if (fade > 0.02) {
      var gl = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, r * 1.1);
      gl.addColorStop(0, 'rgba(225,255,248,' + (0.28 * fade).toFixed(3) + ')');
      gl.addColorStop(1, 'rgba(225,255,248,0)');
      ctx.fillStyle = gl;
      ctx.beginPath(); ctx.ellipse(h.x, h.y, r * 1.2, r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return;
  }

  // 表层微泛油光的白头油脂带
  var oilA = 0.24 * (1 - h.p * 0.85);
  var og = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, r * 1.2);
  og.addColorStop(0, 'rgba(248,228,186,' + oilA.toFixed(3) + ')');
  og.addColorStop(1, 'rgba(248,228,186,0)');
  ctx.fillStyle = og;
  ctx.beginPath(); ctx.ellipse(h.x, h.y, r * 1.3, r * 0.78, 0, 0, Math.PI * 2); ctx.fill();

  for (var i = 0; i < dots.length; i++) {
    var d = dots[i];
    var rem = 1 - d.clean;
    if (rem <= 0.05) continue;
    var px = h.x + d.dx, py = h.y + d.dy;
    ctx.fillStyle = 'rgba(252,240,206,' + (0.88 * rem).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(px, py, d.r * rem * 1.05, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(192,138,108,' + (0.45 * rem).toFixed(3) + ')';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  ctx.restore();
}

function drawMilia(h) {
  ctx.save();
  var r = h.size || 8.5;
  var x = h.x + (h.shake ? Math.sin(S.t * 55) * h.shake * 2 : 0);
  var y = h.y;
  if (h.done) {
    var fade = Math.max(0, 1 - h.doneT * 0.65);
    if (fade > 0.02) {
      ctx.fillStyle = 'rgba(176,112,92,' + (0.22 * fade).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, y, 2.2 * fade + 0.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return;
  }
  // 眼周细腻微隆起
  var mound = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, r * 1.65);
  mound.addColorStop(0, 'rgba(255,244,234,0.45)');
  mound.addColorStop(0.6, 'rgba(220,158,136,0.18)');
  mound.addColorStop(1, 'rgba(220,158,136,0)');
  ctx.fillStyle = mound;
  ctx.beginPath(); ctx.arc(x, y, r * 1.65, 0, Math.PI * 2); ctx.fill();

  var popP = h.open >= 1 ? clamp((h.p - 0.45) / 0.55, 0, 1) : 0;
  var py = y - popP * 11;
  var pr = r * (0.64 + popP * 0.18);

  // 表皮下的硬质乳白珍珠颗粒
  var pg = ctx.createRadialGradient(x - pr * 0.32, py - pr * 0.32, 0.5, x, py, pr);
  pg.addColorStop(0, '#ffffff');
  pg.addColorStop(0.65, '#faf3e6');
  pg.addColorStop(1, '#e0cbb4');
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.arc(x, py, pr, 0, Math.PI * 2); ctx.fill();

  // 未刺破前盖一层极薄半透明表皮
  if (h.open < 1) {
    ctx.fillStyle = 'rgba(244,202,178,' + (0.36 * (1 - h.open)).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(x, y, pr * 1.05, 0, Math.PI * 2); ctx.fill();
  } else {
    // 已刺破的微创小破口
    ctx.strokeStyle = 'rgba(156,78,60,0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x, y, r * 0.48, 0.2, Math.PI - 0.2); ctx.stroke();
  }

  // 珠光反光点
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(x - pr * 0.32, py - pr * 0.32, pr * 0.24, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawDryskin(h) {
  ctx.save();
  var r = h.size || 20;
  var x = h.x + (h.shake ? Math.sin(S.t * 55) * h.shake * 2 : 0);
  var y = h.y;
  if (h.done) {
    // 撕净后露出粉嫩水润的新肌柔光
    var fade = Math.max(0, 1 - h.doneT * 0.4);
    if (fade > 0.02) {
      var fresh = ctx.createRadialGradient(x, y, 2, x, y, r * 1.1);
      fresh.addColorStop(0, 'rgba(255,226,216,' + (0.38 * fade).toFixed(3) + ')');
      fresh.addColorStop(1, 'rgba(255,226,216,0)');
      ctx.fillStyle = fresh;
      ctx.beginPath(); ctx.arc(x, y, r * 1.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return;
  }

  var peelP = h.soft ? clamp((h.p - 0.40) / 0.60, 0, 1) : 0;
  var ang = Math.atan2(h.gy, h.gx);
  ctx.translate(x, y);
  ctx.rotate(ang);

  // 底部露出的粉嫩新肌肤（随着撕皮越来越多露出来）
  if (peelP > 0.02) {
    var freshG = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
    freshG.addColorStop(0, 'rgba(248,196,184,' + (0.45 * peelP).toFixed(3) + ')');
    freshG.addColorStop(1, 'rgba(248,196,184,0)');
    ctx.fillStyle = freshG;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.95, r * 0.65, 0, 0, Math.PI * 2); ctx.fill();
  }

  // 死皮贴片本体（随撕开进度沿方向卷起、缩短、翻折！）
  var shift = peelP * r * 1.15;
  var remScale = 1 - peelP * 0.55;
  ctx.save();
  ctx.translate(shift, 0);
  // 翘起边缘的轻微投影
  ctx.fillStyle = 'rgba(130,78,56,' + (0.16 + peelP * 0.14).toFixed(3) + ')';
  ctx.beginPath();
  ctx.moveTo(-r * 0.85 * remScale, -r * 0.36);
  ctx.quadraticCurveTo(0, -r * 0.58, r * 0.85 * remScale, -r * 0.18);
  ctx.quadraticCurveTo(r * 0.4 * remScale, r * 0.52, -r * 0.72 * remScale, r * 0.42);
  ctx.closePath();
  ctx.fill();

  // 半透明干皮本体（软化前偏干白，软化后水润半透）
  ctx.fillStyle = h.soft ? 'rgba(255,244,234,0.52)' : 'rgba(255,248,242,0.78)';
  ctx.strokeStyle = h.soft ? 'rgba(255,252,248,0.68)' : 'rgba(235,212,194,0.88)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-r * 0.85 * remScale - 1, -r * 0.38 - 1);
  ctx.quadraticCurveTo(0, -r * 0.60, r * 0.85 * remScale, -r * 0.20);
  ctx.quadraticCurveTo(r * 0.38 * remScale, r * 0.48, -r * 0.72 * remScale, r * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 翻卷的高光折边
  if (peelP > 0.08) {
    ctx.strokeStyle = 'rgba(255,255,255,0.78)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.7 * remScale, -r * 0.32);
    ctx.quadraticCurveTo(-r * 0.5 * remScale, 0, -r * 0.6 * remScale, r * 0.32);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

/* 真实 3D 毛孔深坑/痘坑 + 动态弹性收缩渲染器
   - 刚挤出/拔塞时：毛孔仍处于扩张状态（立体深阴影 + 右下缘受光高光唇边 + 微红泛晕）
   - 随后 4.5 秒内缓慢弹性回缩，但不会魔术般抹平，始终保留真实紧致毛孔/浅痘坑，直到洁面收尾 */
function drawPoreCrater(x, y, baseR, depth, doneT, minScale, repaired) {
  var t = clamp(doneT / 4.5, 0, 1);
  var ease = 1 - Math.pow(1 - t, 2.4);
  var rep = clamp(repaired || 0, 0, 1);
  var washTighten = (S.phase === 'wash' && S.wash) ? (1 - S.wash.cov * 0.25) : 1;
  // 涂抹收敛精华或冰滚轮后，肉眼可见深毛孔迅速收缩变细、泛红消退！
  var repTighten = 1 - rep * 0.56;
  var scale = lerp(1.08, minScale || 0.48, ease) * washTighten * repTighten;
  var r = baseR * scale;
  var effDepth = depth * (1 - rep * 0.52);
  var redAlpha = lerp(0.32, 0.10, ease) * washTighten * (1 - rep * 0.85);

  ctx.save();
  // 1. 刚拔完/挤完周边的微红充血圈
  if (redAlpha > 0.01) {
    var flush = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 2.3);
    flush.addColorStop(0, 'rgba(196,94,78,' + redAlpha.toFixed(3) + ')');
    flush.addColorStop(1, 'rgba(196,94,78,0)');
    ctx.fillStyle = flush;
    ctx.beginPath(); ctx.arc(x, y, r * 2.3, 0, Math.PI * 2); ctx.fill();
  }
  // 涂完收敛精华后的一层水润冰透光晕
  if (rep > 0.08) {
    var cool = ctx.createRadialGradient(x, y, 1, x, y, r * 2.4);
    cool.addColorStop(0, 'rgba(198,255,244,' + (0.28 * rep).toFixed(3) + ')');
    cool.addColorStop(1, 'rgba(198,255,244,0)');
    ctx.fillStyle = cool;
    ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, Math.PI * 2); ctx.fill();
  }

  // 2. 外圈微隆起的受压坑沿
  ctx.strokeStyle = 'rgba(255,244,234,' + (0.42 * (1 - ease * 0.35) * (1 - rep * 0.3)).toFixed(3) + ')';
  ctx.lineWidth = Math.max(1.0, r * 0.22);
  ctx.beginPath(); ctx.arc(x + r * 0.08, y + r * 0.08, r * 1.05, 0.15, Math.PI * 0.92); ctx.stroke();

  // 3. 深邃立体镂空坑洞（左上内壁深影 + 底部深红褐孔底）
  var hole = ctx.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.08, x, y, r);
  hole.addColorStop(0, 'rgba(48,20,14,' + (0.82 * effDepth).toFixed(3) + ')');
  hole.addColorStop(0.55, 'rgba(98,46,34,' + (0.64 * effDepth).toFixed(3) + ')');
  hole.addColorStop(0.88, 'rgba(148,86,66,' + (0.36 * effDepth).toFixed(3) + ')');
  hole.addColorStop(1, 'rgba(148,86,66,0)');
  ctx.fillStyle = hole;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();

  // 4. 坑口左上内边缘锐利暗线（强化 3D 凹陷感）
  ctx.strokeStyle = 'rgba(62,28,18,' + (0.48 * effDepth).toFixed(3) + ')';
  ctx.lineWidth = Math.max(0.8, r * 0.15);
  ctx.beginPath(); ctx.arc(x, y, r * 0.88, Math.PI * 1.05, Math.PI * 1.92); ctx.stroke();
  ctx.restore();
}

function drawGiantBlackhead(h) {
  ctx.save();
  var r = h.size || 13.5;
  var x = h.x + (h.shake ? Math.sin(S.t * 55) * h.shake * 2.5 : 0);
  var y = h.y;

  if (h.done) {
    drawPoreCrater(x, y, r * 0.82, 1.0, h.doneT, 0.54, h.repaired);
    ctx.restore();
    return;
  }

  // 拔塞过程中毛孔口明显动态扩张（1.0x -> 1.38x）
  var extP = h.soft ? clamp((h.p - 0.35) / 0.65, 0, 1) : 0;
  var dilate = 1 + extP * 0.36 + (h.held ? 0.08 : 0);
  var dr = r * dilate;

  // 扩张毛孔外圈微红隆起
  var rim = ctx.createRadialGradient(x, y, dr * 0.5, x, y, dr * 2.2);
  rim.addColorStop(0, 'rgba(182,92,74,' + (0.28 + extP * 0.20 + h.red * 0.25).toFixed(3) + ')');
  rim.addColorStop(1, 'rgba(182,92,74,0)');
  ctx.fillStyle = rim;
  ctx.beginPath(); ctx.arc(x, y, dr * 2.2, 0, Math.PI * 2); ctx.fill();

  // 动态扩张的深毛孔口 + 受拉紧绷的高光唇边
  var pore = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, dr * 1.15);
  pore.addColorStop(0, '#361e16');
  pore.addColorStop(0.72, '#8c5640');
  pore.addColorStop(1, 'rgba(200,140,114,0)');
  ctx.fillStyle = pore;
  ctx.beginPath(); ctx.arc(x, y, dr * 1.15, 0, Math.PI * 2); ctx.fill();
  if (extP > 0.05) {
    ctx.strokeStyle = 'rgba(255,244,234,' + (0.35 * extP).toFixed(3) + ')';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, dr * 1.02, 0.2, Math.PI * 0.9); ctx.stroke();
  }

  // 未软化前的硬角质环
  if (!h.soft) {
    ctx.strokeStyle = 'rgba(226,188,150,0.72)';
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(x, y, r * 0.96, 0, Math.PI * 2); ctx.stroke();
  }

  // 拔塞进度：一根粗实的长条角质硬栓缓缓拔出！
  var extLen = extP * 44;
  var ex = x + h.gx * extLen;
  var ey = y + h.gy * extLen;

  if (extP > 0.03) {
    // 硬栓投影
    ctx.strokeStyle = 'rgba(90,48,32,0.26)';
    ctx.lineWidth = r * 1.05;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 2.5, y + 3.5); ctx.lineTo(ex + 2.5, ey + 3.5); ctx.stroke();

    // 长条厚实角质栓本体（底部乳黄、中段琥珀、顶端氧化黑褐）
    var corkG = ctx.createLinearGradient(x, y, ex, ey);
    corkG.addColorStop(0, '#f2dfa8');
    corkG.addColorStop(0.55, '#d2b076');
    corkG.addColorStop(0.85, '#593d2d');
    corkG.addColorStop(1, '#2a1b14');
    ctx.strokeStyle = corkG;
    ctx.lineWidth = r * 0.98;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
  }

  // 顶端的超大氧化深色黑头帽
  var cap = ctx.createRadialGradient(ex - r * 0.22, ey - r * 0.22, 0.5, ex, ey, r * 0.72);
  cap.addColorStop(0, '#5a4236');
  cap.addColorStop(0.55, '#301f17');
  cap.addColorStop(1, '#1a100b');
  ctx.fillStyle = cap;
  ctx.beginPath(); ctx.arc(ex, ey, r * 0.72, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,242,228,0.34)';
  ctx.beginPath(); ctx.arc(ex - r * 0.22, ey - r * 0.22, r * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawInWorldGuide(h) {
  var a = h.held ? 0.95 : h.hover * 0.85;
  var needTool = toolFor(h);
  var wrong = S.tool !== needTool;
  ctx.save();
  ctx.globalAlpha = a;

  // 环绕患处的柔光进度圈
  var ringR = Math.max(20, (h.size || 10) + 14);
  ctx.strokeStyle = wrong ? 'rgba(255,155,120,0.45)' : 'rgba(255,248,238,0.35)';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.arc(h.x, h.y, ringR, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  if (h.p > 0.01) {
    ctx.strokeStyle = h.overStreak ? '#ff8b78' : '#7ee0b0';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(h.x, h.y, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * h.p);
    ctx.stroke();
  }

  // 方向引导虚线箭头（拔毛、挑皮下毛、挤黑头、软化后撕皮/拔大塞）
  if (!wrong && (h.type === 'hair' || h.type === 'underhair' || (h.type === 'blackhead' && (!h.fused || h.soft)) || (h.type === 'dryskin' && h.soft) || (h.type === 'giant_blackhead' && h.soft))) {
    var gx = h.gx, gy = h.gy;
    if (h.type === 'hair') { var gg = hairGeom(h); gx = gg.gx; gy = gg.gy; }
    var phase = (S.t * 2.2) % 1;
    var startD = ringR + 4;
    var len = 30;
    var sx = h.x + gx * startD, sy = h.y + gy * startD;
    var ex = h.x + gx * (startD + len), ey = h.y + gy * (startD + len);

    ctx.strokeStyle = 'rgba(255,250,242,0.82)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.lineDashOffset = -phase * 16;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.setLineDash([]);

    // 箭头头部
    var ang = Math.atan2(gy, gx);
    ctx.fillStyle = 'rgba(255,250,242,0.92)';
    ctx.beginPath();
    ctx.moveTo(ex + Math.cos(ang) * 5, ey + Math.sin(ang) * 5);
    ctx.lineTo(ex + Math.cos(ang + 2.4) * 6, ey + Math.sin(ang + 2.4) * 6);
    ctx.lineTo(ex + Math.cos(ang - 2.4) * 6, ey + Math.sin(ang - 2.4) * 6);
    ctx.closePath();
    ctx.fill();
  }

  // 小胶囊标签（仅在未按住时显示，避免遮挡）
  if (!h.held) {
    var txt = wrong ? ('需换：' + TOOLS_META[needTool].name) : h.grade;
    ctx.font = '600 11px "PingFang SC","Microsoft YaHei",sans-serif';
    var tw = ctx.measureText(txt).width;
    var lx = clamp(h.x - (tw + 16) * 0.5, 16, W - tw - 32);
    var ly = h.y + ringR + 12;
    ctx.fillStyle = wrong ? 'rgba(135,52,38,0.82)' : 'rgba(42,26,20,0.68)';
    roundRect(ctx, lx, ly, tw + 16, 22, 11); ctx.fill();
    ctx.fillStyle = '#fff6ec';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, lx + (tw + 16) * 0.5, ly + 11.5);
  }
  ctx.restore();
}

function drawHair(h) {
  ctx.save();
  // 清理完成后：毛孔迅速柔和收缩淡去
  if (h.done) {
    var fade = Math.max(0, 1 - h.doneT * 0.7);
    if (fade > 0.02) {
      ctx.fillStyle = 'rgba(166,104,84,' + (0.28 * fade).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(h.x, h.y, 2.6 * fade + 1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return;
  }

  var g = hairGeom(h);
  // 轻微泛红（按压或过猛）
  if (h.red > 0.02) {
    var rg = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, 24);
    rg.addColorStop(0, 'rgba(218,98,82,' + (0.28 * h.red).toFixed(3) + ')');
    rg.addColorStop(1, 'rgba(218,98,82,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(h.x, h.y, 24, 0, Math.PI * 2); ctx.fill();
  }

  // 毛囊口自然微凹阴影
  var poreG = ctx.createRadialGradient(h.x, h.y, 0.5, h.x, h.y, h.width * 2.1);
  poreG.addColorStop(0, 'rgba(92,50,36,0.48)');
  poreG.addColorStop(0.55, 'rgba(148,88,66,0.18)');
  poreG.addColorStop(1, 'rgba(148,88,66,0)');
  ctx.fillStyle = poreG;
  ctx.beginPath(); ctx.arc(h.x, h.y, h.width * 2.1, 0, Math.PI * 2); ctx.fill();

  // 采样柔软三次贝塞尔毛干点列（用于绘制根粗尖细的真实柔软毛发）
  var steps = 14, pts = [];
  for (var si = 0; si <= steps; si++) {
    var t = si / steps, mt = 1 - t;
    var bx = mt * mt * mt * h.x + 3 * mt * mt * t * g.c1x + 3 * mt * t * t * g.c2x + t * t * t * g.tipX;
    var by = mt * mt * mt * h.y + 3 * mt * mt * t * g.c1y + 3 * mt * t * t * g.c2y + t * t * t * g.tipY;
    pts.push({ x: bx, y: by });
  }

  // 毛干投射在皮肤上的柔和接触影
  ctx.strokeStyle = 'rgba(96,52,36,0.16)';
  ctx.lineWidth = h.width * 0.85;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(h.x + 2, h.y + 3);
  ctx.bezierCurveTo(g.c1x + 3, g.c1y + 4, g.c2x + 3.5, g.c2y + 4.5, g.tipX + 4, g.tipY + 5);
  ctx.stroke();

  // 根粗尖细的柔软毛干本体（分段平滑收细，彻底告别“硬火柴棍”感！）
  var hGrad = ctx.createLinearGradient(h.x, h.y, g.tipX, g.tipY);
  if (h.p > 0.15) {
    hGrad.addColorStop(0, '#f3e5d8');
    hGrad.addColorStop(Math.min(0.28, h.p * 0.30), '#8f6b56');
    hGrad.addColorStop(0.45, '#3b251c');
    hGrad.addColorStop(1, '#261712');
  } else {
    hGrad.addColorStop(0, '#442b20');
    hGrad.addColorStop(1, '#241611');
  }
  ctx.strokeStyle = hGrad;
  ctx.lineCap = 'round';
  for (var seg = 0; seg < steps; seg++) {
    var frac = (seg + 0.5) / steps;
    var segW = h.width * lerp(1.0, 0.34, Math.pow(frac, 1.15));
    ctx.lineWidth = Math.max(0.9, segW);
    ctx.beginPath();
    ctx.moveTo(pts[seg].x, pts[seg].y);
    ctx.lineTo(pts[seg + 1].x, pts[seg + 1].y);
    ctx.stroke();
  }

  // 柔顺高光丝线
  ctx.strokeStyle = 'rgba(255,236,220,0.22)';
  ctx.lineWidth = Math.max(0.7, h.width * 0.20);
  ctx.beginPath();
  ctx.moveTo(h.x - g.nx * h.width * 0.16, h.y - g.ny * h.width * 0.16);
  ctx.bezierCurveTo(
    g.c1x - g.nx * h.width * 0.16, g.c1y - g.ny * h.width * 0.16,
    g.c2x - g.nx * h.width * 0.12, g.c2y - g.ny * h.width * 0.12,
    g.tipX - g.nx * h.width * 0.06, g.tipY - g.ny * h.width * 0.06
  );
  ctx.stroke();

  // 拔出过半时在毛根处画出饱满半透明白根球
  if (h.p > 0.32) {
    var ba = smoothstep(0.32, 0.8, h.p);
    ctx.fillStyle = 'rgba(255,248,240,' + (0.88 * ba).toFixed(3) + ')';
    ctx.beginPath();
    ctx.ellipse(h.x + g.gx * 3, h.y + g.gy * 3, h.width * 0.65, h.width * 0.9, Math.atan2(g.gy, g.gx), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBlackhead(h) {
  ctx.save();
  var r = h.size;
  if (h.done) {
    // 清理完留下的真实立体空毛孔，随后 4.5 秒内自然弹性收缩
    drawPoreCrater(h.x, h.y, r * (h.fused ? 0.72 : 0.62), h.fused ? 0.9 : 0.75, h.doneT, 0.44, h.repaired);
    ctx.restore();
    return;
  }

  var sx = h.shake ? Math.sin(S.t * 55) * h.shake * 2.5 : 0;
  var x = h.x + sx, y = h.y;

  // 过猛泛红或顽固黑头周边的微红隆起
  var rimAlpha = (h.fused ? 0.22 : 0.12) + h.red * 0.28;
  var rim = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 2.1);
  rim.addColorStop(0, 'rgba(186,104,84,' + rimAlpha.toFixed(3) + ')');
  rim.addColorStop(1, 'rgba(186,104,84,0)');
  ctx.fillStyle = rim;
  ctx.beginPath(); ctx.arc(x, y, r * 2.1, 0, Math.PI * 2); ctx.fill();

  // 毛孔扩张口（柔和边缘 + 顶部微影）
  var pore = ctx.createRadialGradient(x - r * 0.15, y - r * 0.15, r * 0.1, x, y, r * 1.15);
  pore.addColorStop(0, '#5a3a2c');
  pore.addColorStop(0.7, '#9c664e');
  pore.addColorStop(1, 'rgba(210,152,126,0)');
  ctx.fillStyle = pore;
  ctx.beginPath(); ctx.arc(x, y, r * 1.15, 0, Math.PI * 2); ctx.fill();

  // 顽固黑头未软化前：外圈略显干硬角质层
  if (h.fused && !h.soft) {
    ctx.strokeStyle = 'rgba(226,188,154,0.65)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(x, y, r * 0.92, 0, Math.PI * 2); ctx.stroke();
  } else if (h.fused && h.soft) {
    // 软化后的水润柔光圈
    ctx.strokeStyle = 'rgba(255,250,242,0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, r * 0.95, 0, Math.PI * 2); ctx.stroke();
  }

  // 挤出过程：乳黄色油脂柱缓缓顶出并微卷！
  var extP = h.fused ? Math.max(0, (h.p - 0.35) / 0.65) : h.p;
  if (extP > 0.03) {
    var extLen = extP * (h.fused ? 30 : 22);
    var ex = x + h.gx * extLen;
    var ey = y + h.gy * extLen;
    var cx = x + h.gx * extLen * 0.55 - h.gy * extP * 5;
    var cy = y + h.gy * extLen * 0.55 + h.gx * extP * 5;

    // 油脂柱投影
    ctx.strokeStyle = 'rgba(110,64,44,0.22)';
    ctx.lineWidth = r * 0.9;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 2, y + 3); ctx.quadraticCurveTo(cx + 2, cy + 3, ex + 2, ey + 3); ctx.stroke();

    // 乳白色油脂柱本体
    var sg = ctx.createLinearGradient(x, y, ex, ey);
    sg.addColorStop(0, '#f5e4be');
    sg.addColorStop(0.72, '#e8cf9b');
    sg.addColorStop(1, '#4c382c');
    ctx.strokeStyle = sg;
    ctx.lineWidth = r * 0.85;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke();

    // 顶端氧化深色黑头帽
    ctx.fillStyle = '#3b2920';
    ctx.beginPath(); ctx.arc(ex, ey, r * 0.54, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,244,230,0.35)';
    ctx.beginPath(); ctx.arc(ex - r * 0.16, ey - r * 0.16, r * 0.16, 0, Math.PI * 2); ctx.fill();
  } else {
    // 静止时的氧化黑头芯
    var core = ctx.createRadialGradient(x - r * 0.2, y - r * 0.2, 0.5, x, y, r * 0.68);
    core.addColorStop(0, '#5a4438');
    core.addColorStop(0.55, '#38261d');
    core.addColorStop(1, '#22150f');
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(x, y, r * 0.66, 0, Math.PI * 2); ctx.fill();

    // 油脂微弱反光点
    ctx.fillStyle = 'rgba(255,244,232,0.32)';
    ctx.beginPath(); ctx.arc(x - r * 0.22, y - r * 0.22, r * 0.16, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawPimple(h) {
  ctx.save();
  var r = h.size;
  var x = h.x + (h.shake ? Math.sin(S.t * 55) * h.shake * 2.5 : 0);
  var y = h.y;

  if (h.done) {
    if (h.state === 'mature') {
      // 大痘挤完痘根后：留下真实的 3D 凹陷痘坑/敞开毛孔，缓慢弹性回缩
      drawPoreCrater(x, y, r * 0.62, 0.92, h.doneT, 0.50, h.repaired);
    } else {
      var fade = Math.max(0, 1 - h.doneT * 0.45);
      if (fade > 0.02) {
        var g = ctx.createRadialGradient(x, y, 1, x, y, r * 1.45);
        g.addColorStop(0, 'rgba(208,128,112,' + (0.22 * fade).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(208,128,112,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r * 1.45, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  var isInflamed = h.state === 'inflamed';

  // 1) 成熟爆浆大痘（三段式视觉表现）
  if (!isInflamed) {
    var st = h.pimpleStage || 'burst';
    var haloR = r * (st === 'burst' ? 2.25 : 1.9);
    var haloA = (st === 'burst' ? 0.34 : 0.24) + h.red * 0.22;
    var halo = ctx.createRadialGradient(x, y, r * 0.25, x, y, haloR);
    halo.addColorStop(0, 'rgba(218,88,78,' + haloA.toFixed(3) + ')');
    halo.addColorStop(0.55, 'rgba(224,112,98,' + (haloA * 0.45).toFixed(3) + ')');
    halo.addColorStop(1, 'rgba(224,112,98,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(x, y, haloR, 0, Math.PI * 2); ctx.fill();

    if (st === 'burst') {
      // 鼓胀欲破的大白头：按压时微微膨胀紧绷
      var press = clamp(h.p / 0.35, 0, 1);
      var moundR = r * (1.16 + press * 0.14);
      var mound = ctx.createRadialGradient(x - moundR * 0.28, y - moundR * 0.28, 1, x, y, moundR);
      mound.addColorStop(0, 'rgba(248,196,174,0.92)');
      mound.addColorStop(0.65, 'rgba(220,126,108,0.72)');
      mound.addColorStop(1, 'rgba(198,112,96,0)');
      ctx.fillStyle = mound;
      ctx.beginPath(); ctx.arc(x, y, moundR, 0, Math.PI * 2); ctx.fill();

      // 饱满晶莹的乳黄白头穹顶
      var wr = r * (0.48 + press * 0.16);
      var wg = ctx.createRadialGradient(x - wr * 0.28, y - wr * 0.28, 0.5, x, y, wr);
      wg.addColorStop(0, 'rgba(255,253,242,0.98)');
      wg.addColorStop(0.65, 'rgba(246,228,176,0.92)');
      wg.addColorStop(1, 'rgba(232,198,144,0)');
      ctx.fillStyle = wg;
      ctx.beginPath(); ctx.arc(x, y, wr, 0, Math.PI * 2); ctx.fill();

      // 紧绷高光点
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath(); ctx.arc(x - wr * 0.3, y - wr * 0.3, wr * 0.22, 0, Math.PI * 2); ctx.fill();
    } else if (st === 'wipe') {
      // 爆开后的敞开毛孔 + 里面隐约可见的深层白痘根
      var openPore = ctx.createRadialGradient(x, y, 1, x, y, r * 0.72);
      openPore.addColorStop(0, '#8d4c3e');
      openPore.addColorStop(0.65, 'rgba(196,108,92,0.55)');
      openPore.addColorStop(1, 'rgba(196,108,92,0)');
      ctx.fillStyle = openPore;
      ctx.beginPath(); ctx.arc(x, y, r * 0.72, 0, Math.PI * 2); ctx.fill();

      // 留在毛孔深处的痘根尖尖
      ctx.fillStyle = 'rgba(250,236,204,0.88)';
      ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();

      // 爆浆后散落在皮肤上的不规则乳白浆滴（用棉签逐个擦掉）
      for (var i = 0; i < h.splatter.length; i++) {
        var sp = h.splatter[i];
        var rem = 1 - sp.clean;
        if (rem <= 0.04) continue;
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(sp.rot);
        ctx.globalAlpha = rem * 0.94;
        // 淡淡阴影
        ctx.fillStyle = 'rgba(130,78,56,0.18)';
        ctx.beginPath(); ctx.ellipse(1.2, 1.8, sp.rx * rem, sp.ry * rem, 0, 0, Math.PI * 2); ctx.fill();
        // 乳白膏体
        var sg = ctx.createRadialGradient(-sp.rx * 0.25, -sp.ry * 0.25, 0.5, 0, 0, Math.max(sp.rx, sp.ry) * rem);
        sg.addColorStop(0, '#fffdf4');
        sg.addColorStop(0.7, '#f2e0b6');
        sg.addColorStop(1, '#dfc490');
        ctx.fillStyle = sg;
        ctx.beginPath(); ctx.ellipse(0, 0, sp.rx * rem, sp.ry * rem, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    } else {
      // root 阶段：擦净后的毛孔中，一颗坚实圆润的乳白痘根缓缓顶出！
      var rp = clamp((h.p - 0.70) / 0.30, 0, 1);
      var pore2 = ctx.createRadialGradient(x, y, 1, x, y, r * 0.78);
      pore2.addColorStop(0, '#7c3f34');
      pore2.addColorStop(0.65, 'rgba(196,108,92,0.5)');
      pore2.addColorStop(1, 'rgba(196,108,92,0)');
      ctx.fillStyle = pore2;
      ctx.beginPath(); ctx.arc(x, y, r * 0.78, 0, Math.PI * 2); ctx.fill();

      // 坚实圆润的痘根颗粒（不是细长黑头，而是饱满的一小颗硬芯！）
      var liftY = y - rp * 16;
      var liftX = x + Math.sin(rp * Math.PI) * 3;
      var rootR = 3.8 + rp * 3.4;
      // 投影
      ctx.fillStyle = 'rgba(110,58,42,0.22)';
      ctx.beginPath(); ctx.ellipse(liftX + 2, liftY + 3, rootR * 0.9, rootR * 1.15, 0.15, 0, Math.PI * 2); ctx.fill();
      // 饱满乳白痘根本体
      var rg = ctx.createRadialGradient(liftX - rootR * 0.3, liftY - rootR * 0.3, 0.5, liftX, liftY, rootR * 1.25);
      rg.addColorStop(0, '#ffffff');
      rg.addColorStop(0.6, '#f6e7c4');
      rg.addColorStop(1, '#d8bc8a');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.ellipse(liftX, liftY, rootR * 0.92, rootR * 1.22, 0.15, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return;
  }

  // 2) 泛红敏感痘：棉签轻敷舒缓消红
  var calm = h.p;
  var haloR2 = r * 2.6 * (1 - calm * 0.3);
  var haloA2 = 0.42 * (1 - calm * 0.72) + h.red * 0.22;
  var halo2 = ctx.createRadialGradient(x, y, r * 0.25, x, y, haloR2);
  halo2.addColorStop(0, 'rgba(216,86,78,' + haloA2.toFixed(3) + ')');
  halo2.addColorStop(0.55, 'rgba(224,110,98,' + (haloA2 * 0.45).toFixed(3) + ')');
  halo2.addColorStop(1, 'rgba(224,110,98,0)');
  ctx.fillStyle = halo2;
  ctx.beginPath(); ctx.arc(x, y, haloR2, 0, Math.PI * 2); ctx.fill();

  var moundR2 = r * (1.15 - calm * 0.35);
  var mound2 = ctx.createRadialGradient(x - moundR2 * 0.28, y - moundR2 * 0.28, 1, x, y, moundR2);
  mound2.addColorStop(0, 'rgba(246,162,150,' + (0.85 - calm * 0.4).toFixed(3) + ')');
  mound2.addColorStop(0.65, 'rgba(216,102,92,' + (0.72 - calm * 0.45).toFixed(3) + ')');
  mound2.addColorStop(1, 'rgba(196,96,86,0)');
  ctx.fillStyle = mound2;
  ctx.beginPath(); ctx.arc(x, y, moundR2, 0, Math.PI * 2); ctx.fill();

  if (calm > 0.1) {
    ctx.fillStyle = 'rgba(220,255,248,' + (0.32 * calm).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.28, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawUnderhair(h) {
  var pts = h.coilPts;
  ctx.save();

  // 计算皮下卷曲毛发剩余未抽出的比例（从 1.0 丝滑解卷到 0）
  var extractP = h.done ? 1 : (h.open >= 1 ? clamp((h.p - 0.40) / 0.60, 0, 1) : 0);
  var tunnelFade = h.done ? Math.max(0, 1 - h.doneT * 0.48) : 1;

  // 1) 皮下空腔通道轨迹（毛被抽走后，皮肤底下隐约留下一道半透明淡粉轨迹，随后缓缓愈合）
  if (pts && pts.length > 2 && tunnelFade > 0.02) {
    if (extractP > 0.02) {
      var cutIdx = Math.max(1, Math.floor(pts.length * (1 - extractP)));
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(212,138,122,' + (0.28 * tunnelFade).toFixed(3) + ')';
      ctx.lineWidth = h.width * 1.45;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (var ti = 1; ti < pts.length; ti++) ctx.lineTo(pts[ti].x, pts[ti].y);
      ctx.stroke();
      // 通道边缘的微弱水润高光
      ctx.strokeStyle = 'rgba(255,244,236,' + (0.22 * tunnelFade).toFixed(3) + ')';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // 2) 仍在皮下的卷曲毛发（隔着薄薄半透明角质层清晰隐约可见！）
    if (!h.done && extractP < 0.96) {
      var remCount = Math.max(2, Math.floor(pts.length * (1 - extractP)));
      // 皮下微隆起的半透明小红丘
      var bump = ctx.createRadialGradient(h.x, h.y, 3, h.x, h.y, 26);
      bump.addColorStop(0, 'rgba(214,130,112,' + (0.26 + h.red * 0.24).toFixed(3) + ')');
      bump.addColorStop(1, 'rgba(214,130,112,0)');
      ctx.fillStyle = bump;
      ctx.beginPath(); ctx.arc(h.x, h.y, 26, 0, Math.PI * 2); ctx.fill();

      // 深色卷曲毛发本体（微微透出表皮）
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(42,26,20,' + (0.62 + h.open * 0.22).toFixed(3) + ')';
      ctx.lineWidth = h.width * 0.92;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (var ci = 1; ci < remCount; ci++) ctx.lineTo(pts[ci].x, pts[ci].y);
      ctx.stroke();

      // 覆盖在卷曲毛发上方的半透明琥珀肤色表皮薄膜（让它真的像“藏在皮肤下面”！）
      ctx.strokeStyle = 'rgba(244,200,174,' + (0.44 * (1 - h.open * 0.45)).toFixed(3) + ')';
      ctx.lineWidth = h.width * 1.45;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3) 挑开阶段：针尖划开的微弱表皮亮线
  if (h.open > 0.05 && h.open < 1) {
    var hl = 14;
    var x0 = h.x - h.gx * hl, y0 = h.y - h.gy * hl;
    var ox = lerp(x0, h.x + h.gx * hl, h.open);
    var oy = lerp(y0, h.y + h.gy * hl, h.open);
    ctx.strokeStyle = 'rgba(255,248,240,0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(ox, oy); ctx.stroke();
  }

  // 4) 拖拽抽出时的丝滑光感拖拽轨迹（拖得越长越解压！）
  if (h.dragTrail && h.dragTrail.length > 1) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var di = 1; di < h.dragTrail.length; di++) {
      var p0 = h.dragTrail[di - 1], p1 = h.dragTrail[di];
      var a = (di / h.dragTrail.length) * Math.min(1, p1.life) * 0.55;
      if (a <= 0.01) continue;
      ctx.strokeStyle = 'rgba(255,248,236,' + a.toFixed(3) + ')';
      ctx.lineWidth = (di / h.dragTrail.length) * 4.2;
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();

  // 刺破后在皮肤上留出极小的微创破口，只探出一小截毛尖头
  if (h.open >= 1 && !h.done) {
    ctx.save();
    ctx.fillStyle = 'rgba(135,62,48,0.62)';
    ctx.beginPath(); ctx.ellipse(h.x, h.y, 4.2, 2.6, Math.atan2(h.gy, h.gx), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,242,232,0.45)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
    drawHair(h);
  }
}

/* ============================================================================
   10. 真实立体工具绘制（含随按压贴近的皮肤接触影，极大增强 3D 沉浸感）
   ========================================================================== */
function drawActiveTool() {
  if (!S.pointer.seen || S.phase !== 'play') return;
  var tx = S.tip.x, ty = S.tip.y;
  var pressed = S.pointer.down ? 1 : 0;
  var shOffX = lerp(12, 3, pressed);
  var shOffY = lerp(16, 4, pressed);
  var shAlpha = lerp(0.16, 0.30, pressed);
  var ang = HANDLE_ANG; // 工具手柄严格沿握持方向延伸，手指按在手柄上绝不挡住患处

  ctx.save();
  if (S.tool === 'tweezer') {
    var pinch = (pressed || S.holding >= 0) ? 0.5 : 5.5;
    ctx.save();
    ctx.translate(tx + shOffX, ty + shOffY);
    ctx.rotate(ang);
    ctx.strokeStyle = 'rgba(72,38,24,' + shAlpha.toFixed(3) + ')';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(148, 0); ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    var mGrad = ctx.createLinearGradient(0, -10, 0, 12);
    mGrad.addColorStop(0, '#f4f6f8');
    mGrad.addColorStop(0.45, '#cfd5dc');
    mGrad.addColorStop(0.8, '#8d96a0');
    mGrad.addColorStop(1, '#dfe4ea');
    ctx.strokeStyle = mGrad;
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(0, -pinch * 0.5); ctx.quadraticCurveTo(58, -7 - pinch * 0.25, 158, -3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, pinch * 0.5); ctx.quadraticCurveTo(58, 7 + pinch * 0.25, 158, 3); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(8, -pinch * 0.45 - 1); ctx.quadraticCurveTo(58, -8, 152, -4); ctx.stroke();
    ctx.restore();
  } else if (S.tool === 'ring') {
    ctx.save();
    ctx.translate(tx + shOffX, ty + shOffY);
    ctx.rotate(ang);
    ctx.strokeStyle = 'rgba(72,38,24,' + shAlpha.toFixed(3) + ')';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(0, 0, 13, 10, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(148, 0); ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    var rGrad = ctx.createLinearGradient(-14, -12, 14, 12);
    rGrad.addColorStop(0, '#ffffff');
    rGrad.addColorStop(0.5, '#c4ccd4');
    rGrad.addColorStop(1, '#7a838e');
    ctx.strokeStyle = rGrad;
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.ellipse(0, 0, 13, 10, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 5.4;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(156, 0); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(16, -1.5); ctx.lineTo(150, -1.5); ctx.stroke();
    ctx.restore();
  } else if (S.tool === 'cotton') {
    ctx.save();
    ctx.translate(tx + shOffX, ty + shOffY);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(72,38,24,' + shAlpha.toFixed(3) + ')';
    ctx.beginPath(); ctx.ellipse(0, 0, 11, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(72,38,24,' + shAlpha.toFixed(3) + ')';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(148, 0); ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    ctx.strokeStyle = '#e5cfa8';
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(156, 0); ctx.stroke();
    ctx.strokeStyle = '#c9ac7f';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(12, 1.5); ctx.lineTo(156, 1.5); ctx.stroke();
    var cg = ctx.createRadialGradient(-3, -3, 1, 0, 0, 12);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(0.7, '#f7f1ea');
    cg.addColorStop(1, '#dfd2c5');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.ellipse(0, 0, 11.5, 8.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (S.tool === 'pick') {
    ctx.save();
    ctx.translate(tx + shOffX, ty + shOffY);
    ctx.rotate(ang);
    ctx.strokeStyle = 'rgba(72,38,24,' + shAlpha.toFixed(3) + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(150, 0); ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    ctx.strokeStyle = '#d8dfe6';
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(42, 0); ctx.stroke();
    ctx.strokeStyle = '#b4bec8';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(42, 0); ctx.lineTo(158, 0); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(44, -1.2); ctx.lineTo(152, -1.2); ctx.stroke();
    ctx.restore();
  } else if (S.tool === 'steam') {
    // 温热纳米喷雾仪：按住喷出柔和温润白雾扇面
    if (pressed) {
      var mistG = ctx.createRadialGradient(tx, ty, 4, tx, ty, 52);
      mistG.addColorStop(0, 'rgba(255,252,248,0.48)');
      mistG.addColorStop(0.55, 'rgba(255,248,242,0.22)');
      mistG.addColorStop(1, 'rgba(255,248,242,0)');
      ctx.fillStyle = mistG;
      ctx.beginPath(); ctx.arc(tx, ty, 52, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    ctx.fillStyle = '#f6f2ee';
    ctx.strokeStyle = '#d4c8be';
    ctx.lineWidth = 1.4;
    roundRect(ctx, 16, -12, 136, 24, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e5c18d';
    ctx.beginPath(); ctx.arc(24, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (S.tool === 'strip') {
    var anyStuckStrip = false;
    for (var si = 0; si < S.hairs.length; si++) {
      if (S.hairs[si].type === 'pore_cluster' && S.hairs[si].stripStuck && !S.hairs[si].done) {
        anyStuckStrip = true;
        break;
      }
    }
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    if (anyStuckStrip) {
      // Step 2 撕扯态：鼻贴已贴在鼻梁上，光标变为「捏住边角」的轻盈夹持环
      ctx.fillStyle = pressed ? 'rgba(158,245,212,0.38)' : 'rgba(255,248,238,0.28)';
      ctx.strokeStyle = pressed ? '#8ef5cc' : 'rgba(255,246,232,0.92)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, pressed ? 10 : 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff9f0';
      ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,244,234,0.42)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(120, 0); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Step 1 贴敷态：手持待贴的哑光白鼻贴片
      ctx.fillStyle = 'rgba(252,248,242,0.94)';
      ctx.strokeStyle = '#d4c6b8';
      ctx.lineWidth = 1.5;
      roundRect(ctx, -18, -14, 46, 28, 10); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,244,234,0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(28, 0); ctx.lineTo(120, 0); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  } else if (S.tool === 'scrubber') {
    // 超声波铲皮机（银色扁平微震金属铲头 + 珍珠白机身）
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    var bladeG = ctx.createLinearGradient(0, -14, 34, 14);
    bladeG.addColorStop(0, '#ffffff');
    bladeG.addColorStop(0.5, '#cbd4de');
    bladeG.addColorStop(1, '#8c96a2');
    ctx.fillStyle = bladeG;
    roundRect(ctx, -4, -13, 38, 26, 4); ctx.fill();
    // 铲头前沿实时推积的乳白油脂白头泥团！
    var pile = S.scrubberPile || 0;
    if (pile > 0.05) {
      var pr = 3 + pile * 6.5;
      ctx.fillStyle = 'rgba(246,236,208,0.94)';
      ctx.beginPath();
      ctx.ellipse(-4, 0, pr * 0.72, Math.min(12.5, 4 + pile * 8.5), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,252,244,0.72)';
      ctx.beginPath();
      ctx.arc(-5, -pr * 0.35, pr * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f8f5f2';
    ctx.strokeStyle = '#d4cbc2';
    ctx.lineWidth = 1.4;
    roundRect(ctx, 32, -14, 124, 28, 13); ctx.fill(); ctx.stroke();
    // 机身微震指示灯
    ctx.fillStyle = pressed ? '#6ee8c0' : '#b8d6cc';
    ctx.beginPath(); ctx.arc(58, 0, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (S.tool === 'serum') {
    // 收敛精华玻璃滴管（透亮薄荷绿精华液 + 滴管尖水滴）
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(210,252,244,0.55)';
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, 6, -5.5, 72, 11, 5); ctx.fill(); ctx.stroke();
    // 金色滴管盖 + 磨砂胶头
    ctx.fillStyle = '#e2be86';
    roundRect(ctx, 76, -8.5, 18, 17, 4); ctx.fill();
    ctx.fillStyle = '#f5efe8';
    roundRect(ctx, 92, -9.5, 58, 19, 9.5); ctx.fill();
    // 尖端晶莹水滴
    ctx.fillStyle = 'rgba(182,250,238,0.92)';
    ctx.beginPath(); ctx.arc(2, 0, pressed ? 4.5 : 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (S.tool === 'roller') {
    // 翡翠冰镇滚轮（温润玉石滚轴 + 香槟金支架）
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    var jadeG = ctx.createLinearGradient(-12, -22, 12, 22);
    jadeG.addColorStop(0, '#c8f2e4');
    jadeG.addColorStop(0.5, '#7ec8b2');
    jadeG.addColorStop(1, '#589e8a');
    ctx.fillStyle = jadeG;
    roundRect(ctx, -10, -21, 20, 42, 10); ctx.fill();
    ctx.strokeStyle = '#e5c188';
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(0, -21); ctx.lineTo(14, -21); ctx.lineTo(28, 0); ctx.lineTo(14, 21); ctx.lineTo(0, 21); ctx.stroke();
    ctx.strokeStyle = '#d9b57c';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(28, 0); ctx.lineTo(152, 0); ctx.stroke();
    ctx.restore();
  }

  // 手柄末端的柔和“握持区”光圈（直观告诉手机玩家：手指按在手柄这儿拖，完全不遮挡患处）
  var gx = tx + HANDLE_DX, gy = ty + HANDLE_DY;
  if (gx > 12 && gx < W - 12 && gy > 100 && gy < H - 80) {
    var pulse = 0.5 + 0.5 * Math.sin(S.t * 4);
    ctx.save();
    ctx.fillStyle = pressed ? 'rgba(255,244,228,0.30)' : ('rgba(255,244,228,' + (0.16 + pulse * 0.10).toFixed(3) + ')');
    ctx.strokeStyle = pressed ? 'rgba(255,248,238,0.85)' : ('rgba(255,246,232,' + (0.45 + pulse * 0.25).toFixed(3) + ')');
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(gx, gy, pressed ? 17 : (19 + pulse * 2), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (!S.firstActionDone) {
      ctx.fillStyle = 'rgba(38,22,16,0.72)';
      roundRect(ctx, gx - 48, gy + 24, 96, 22, 11); ctx.fill();
      ctx.fillStyle = '#fff5e8';
      ctx.font = '600 11px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('按住手柄拖动', gx, gy + 35.5);
    }
    ctx.restore();
  }
  ctx.restore();
}

/* ============================================================================
   11. 男朋友实时反应头像 + 气泡（赋予角色温度与沉浸陪伴感）
   ========================================================================== */
function drawBoyfriendPill() {
  var bf = S.bf;
  var x = 16, y = 78, h = 44;
  ctx.save();
  ctx.font = '500 12.5px "PingFang SC","Microsoft YaHei",sans-serif';
  var line = bf.line || '';
  var maxTextW = W - 102;
  var tw = Math.min(maxTextW, ctx.measureText(line).width);
  var w = Math.max(130, 54 + tw + 18);

  // 磨砂玻璃胶囊
  ctx.fillStyle = 'rgba(38, 24, 18, 0.56)';
  roundRect(ctx, x, y, w, h, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 240, 228, 0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 小头像圆底
  var ax = x + 22, ay = y + 22;
  ctx.fillStyle = bf.mood === 'wince' ? '#f7cfc0' : '#fce3cf';
  ctx.beginPath(); ctx.arc(ax, ay, 16, 0, Math.PI * 2); ctx.fill();

  // 暖棕色短发刘海
  ctx.fillStyle = '#4a3126';
  ctx.beginPath();
  ctx.arc(ax, ay - 2, 16, Math.PI * 1.05, Math.PI * 1.95);
  ctx.quadraticCurveTo(ax + 4, ay - 7, ax - 14, ay - 5);
  ctx.fill();

  // 腮红
  ctx.fillStyle = bf.mood === 'wince' ? 'rgba(232,102,92,0.45)' : 'rgba(238,142,126,0.32)';
  ctx.beginPath(); ctx.ellipse(ax - 7, ay + 4, 3.2, 1.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(ax + 7, ay + 4, 3.2, 1.8, 0, 0, Math.PI * 2); ctx.fill();

  // 眼睛与嘴型随实时情绪变化
  ctx.strokeStyle = '#3d241b';
  ctx.fillStyle = '#3d241b';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  if (bf.mood === 'wince') {
    // > < 皱眉微痛表情
    ctx.beginPath();
    ctx.moveTo(ax - 8, ay - 1); ctx.lineTo(ax - 4, ay + 1); ctx.lineTo(ax - 8, ay + 3);
    ctx.moveTo(ax + 8, ay - 1); ctx.lineTo(ax + 4, ay + 1); ctx.lineTo(ax + 8, ay + 3);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(ax, ay + 8, 2.6, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  } else if (bf.mood === 'happy' || bf.mood === 'bliss') {
    // 弯弯笑眼 ^ ^
    ctx.beginPath();
    ctx.arc(ax - 5.5, ay + 1.5, 3, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ax + 5.5, ay + 1.5, 3, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(ax, ay + 5.5, 3.5, 0.15, Math.PI - 0.15); ctx.stroke();
  } else {
    // 温柔放松的眼神（会自然眨眼）
    if (bf.blinking) {
      ctx.beginPath();
      ctx.moveTo(ax - 7.5, ay + 1); ctx.lineTo(ax - 3.5, ay + 1);
      ctx.moveTo(ax + 3.5, ay + 1); ctx.lineTo(ax + 7.5, ay + 1);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(ax - 5.5, ay + 1, 1.7, 0, Math.PI * 2);
      ctx.arc(ax + 5.5, ay + 1, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath(); ctx.arc(ax, ay + 5.5, 2.8, 0.2, Math.PI - 0.2); ctx.stroke();
  }

  // 台词文字
  ctx.fillStyle = 'rgba(255, 248, 240, 0.94)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(line, x + 46, y + 22.5, maxTextW);
  ctx.restore();
}

/* ============================================================================
   12. 界面绘制：HUD、工具托盘、洗脸、标题页、结算页
   ========================================================================== */
function drawHUD() {
  var L = curLevel();
  ctx.save();

  // 顶部渐变过渡条（轻盈不压抑）
  var topG = ctx.createLinearGradient(0, 0, 0, 96);
  topG.addColorStop(0, 'rgba(34,20,14,0.68)');
  topG.addColorStop(0.65, 'rgba(34,20,14,0.30)');
  topG.addColorStop(1, 'rgba(34,20,14,0)');
  ctx.fillStyle = topG;
  ctx.fillRect(0, 0, W, 96);

  // 返回按钮
  var bBack = { x: 16, y: 22, w: 36, h: 36 };
  S.ui.hudBack = bBack;
  ctx.fillStyle = 'rgba(255,244,234,0.16)';
  roundRect(ctx, bBack.x, bBack.y, bBack.w, bBack.h, 18); ctx.fill();
  ctx.strokeStyle = '#fff5ea'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(bBack.x + 21, bBack.y + 12);
  ctx.lineTo(bBack.x + 14, bBack.y + 18);
  ctx.lineTo(bBack.x + 21, bBack.y + 24);
  ctx.stroke();

  // 关卡标题与进度
  ctx.fillStyle = '#fff7ee';
  ctx.font = '600 17px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  var lvTitle = L.id === 'endless' ? ('随机客人 · ' + L.name) : ('第 ' + L.id + ' 关 · ' + L.name);
  ctx.fillText(S.phase === 'wash' ? '温和洁面 · 补水收尾' : lvTitle, 62, 21);

  ctx.fillStyle = 'rgba(255,238,224,0.78)';
  ctx.font = '12px "PingFang SC","Microsoft YaHei",sans-serif';
  if (S.phase === 'wash') {
    var pct = Math.min(100, Math.round((S.wash.cov / S.wash.need) * 100));
    ctx.fillText('画圈揉出绵密泡沫 · 洁净度 ' + pct + '%', 62, 44);
  } else {
    var done = S.hairs.filter(function (h) { return h.done; }).length;
    ctx.fillText(L.areaTag + ' · 已完成 ' + done + ' / ' + S.hairs.length, 62, 44);
  }

  // 右侧：重开按钮 & 静音按钮
  var bMute = { x: W - 52, y: 22, w: 36, h: 36 };
  var bRestart = { x: W - 96, y: 22, w: 36, h: 36 };
  S.ui.hudMute = bMute;
  S.ui.hudRestart = bRestart;

  // 重开
  ctx.fillStyle = 'rgba(255,244,234,0.16)';
  roundRect(ctx, bRestart.x, bRestart.y, bRestart.w, bRestart.h, 18); ctx.fill();
  ctx.strokeStyle = '#fff5ea'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(bRestart.x + 18, bRestart.y + 18, 7.5, -Math.PI * 0.35, Math.PI * 1.4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(bRestart.x + 21, bRestart.y + 10); ctx.lineTo(bRestart.x + 25, bRestart.y + 13); ctx.lineTo(bRestart.x + 20, bRestart.y + 16); ctx.stroke();

  // 静音
  ctx.fillStyle = Audio.isMuted() ? 'rgba(230,120,104,0.38)' : 'rgba(255,244,234,0.16)';
  roundRect(ctx, bMute.x, bMute.y, bMute.w, bMute.h, 18); ctx.fill();
  ctx.fillStyle = '#fff5ea';
  ctx.beginPath();
  ctx.moveTo(bMute.x + 11, bMute.y + 15);
  ctx.lineTo(bMute.x + 15, bMute.y + 15);
  ctx.lineTo(bMute.x + 20, bMute.y + 11);
  ctx.lineTo(bMute.x + 20, bMute.y + 25);
  ctx.lineTo(bMute.x + 15, bMute.y + 21);
  ctx.lineTo(bMute.x + 11, bMute.y + 21);
  ctx.closePath(); ctx.fill();
  if (Audio.isMuted()) {
    ctx.strokeStyle = '#ffd2c8'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(bMute.x + 23, bMute.y + 15); ctx.lineTo(bMute.x + 28, bMute.y + 21);
    ctx.moveTo(bMute.x + 28, bMute.y + 15); ctx.lineTo(bMute.x + 23, bMute.y + 21);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#fff5ea'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(bMute.x + 21, bMute.y + 18, 4.5, -0.7, 0.7); ctx.stroke();
  }

  ctx.restore();

  // 男朋友实时反应胶囊
  drawBoyfriendPill();

  // 实时「客户舒适度 & 星级预期条」：温柔清理保持 ★★★，粗暴拉扯立刻肉眼可见掉舒适度
  if (S.phase === 'play') {
    ctx.save();
    var cVal = getLiveComfort();
    var cNorm = clamp(cVal / 100, 0, 1);
    var cStars = cVal >= 90 ? '★★★' : (cVal >= 74 ? '★★☆' : '★☆☆');
    var cx = 22, cy = 128, cw = W - 44, ch = 22;
    ctx.fillStyle = 'rgba(38,22,16,0.44)';
    roundRect(ctx, cx, cy, cw, ch, 11); ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,240,226,0.86)';
    ctx.font = '600 10px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('客户舒适度', cx + 10, cy + 11.5);

    var barX = cx + 68, barY = cy + 8, barW = cw - 126, barH = 6;
    ctx.fillStyle = 'rgba(255,244,234,0.16)';
    roundRect(ctx, barX, barY, barW, barH, 3); ctx.fill();
    var barCol = cVal >= 90 ? '#8ef0c4' : (cVal >= 74 ? '#f6cf86' : '#f28b78');
    ctx.fillStyle = barCol;
    roundRect(ctx, barX, barY, Math.max(4, barW * cNorm), barH, 3); ctx.fill();

    ctx.textAlign = 'right';
    ctx.fillStyle = cVal >= 90 ? '#ffe59c' : (cVal >= 74 ? '#f6cf86' : '#ff9e8a');
    ctx.font = '600 10.5px sans-serif';
    ctx.fillText(cStars, cx + cw - 10, cy + 11.5);
    ctx.restore();
  }

  // 洗脸阶段的洁净度柔和进度条
  if (S.phase === 'wash' && S.wash) {
    ctx.save();
    var p = clamp(S.wash.cov / S.wash.need, 0, 1);
    var bx = 24, by = 136, bw = W - 48, bh = 8;
    ctx.fillStyle = 'rgba(42,26,20,0.34)';
    roundRect(ctx, bx, by, bw, bh, 4); ctx.fill();
    if (p > 0.01) {
      var pg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      pg.addColorStop(0, '#9ae6c9'); pg.addColorStop(1, '#fff6d6');
      ctx.fillStyle = pg;
      roundRect(ctx, bx, by, bw * p, bh, 4); ctx.fill();
    }
    ctx.restore();
  }

  // 第 1 关首次操作动态手势示范（零文字成本教会玩家）
  if (S.phase === 'play' && S.level === 0 && !S.firstActionDone && S.hairs.length) {
    var h0 = S.hairs[0];
    if (!h0.done) {
      var g0 = hairGeom(h0);
      var cyc = (S.t * 0.72) % 1;
      var moveT = smoothstep(0.15, 0.78, cyc);
      var alpha = cyc < 0.12 ? cyc / 0.12 : (cyc > 0.85 ? (1 - cyc) / 0.15 : 1);
      var gx = h0.x + g0.gx * (12 + moveT * 62);
      var gy = h0.y + g0.gy * (12 + moveT * 62);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = 'rgba(255,250,242,0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(h0.x + g0.gx * 10, h0.y + g0.gy * 10);
      ctx.lineTo(gx, gy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,250,242,0.92)';
      ctx.beginPath(); ctx.arc(gx, gy, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,250,242,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(gx, gy, 13 + Math.sin(S.t * 6) * 2, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
}

function drawTray() {
  var L = curLevel();
  S.ui.trayBtns = [];
  S.ui.trayRect = null;
  S.ui.quickSwitch = null;
  if (S.phase !== 'play' || !L.tools || L.tools.length < 2) return;

  // 平滑滚动插值（如果正在提示某个工具，自动把它平滑滚到视野中央！）
  if (S.pulseTool && S.pulseT > 0 && !S.trayDragging) {
    scrollTrayToTool(S.pulseTool);
  }
  S.trayScroll += (S.trayTargetScroll - S.trayScroll) * 0.18;

  // 1) 一键直达「智能换工具浮窗」：只要当前有推荐工具（拿错工具 / 进入下一步骤），就在托盘正上方弹出一键切换按钮！
  var qTool = (S.pulseTool && S.pulseT > 0 && S.pulseTool !== S.tool) ? S.pulseTool : null;
  if (!qTool && S.hovered >= 0 && S.hairs[S.hovered] && !S.hairs[S.hovered].done) {
    var hovNeed = toolFor(S.hairs[S.hovered]);
    if (!isToolValidFor(S.tool, S.hairs[S.hovered])) qTool = hovNeed;
  }
  if (qTool && TOOLS_META[qTool]) {
    var qLabel = '✨ 一键切换：' + TOOLS_META[qTool].name + '（' + TOOLS_META[qTool].sub + '）';
    ctx.save();
    ctx.font = '600 12px "PingFang SC","Microsoft YaHei",sans-serif';
    var qw = Math.min(W - 44, ctx.measureText(qLabel).width + 32);
    var qh = 32, qx = (W - qw) * 0.5, qy = H - 128;
    S.ui.quickSwitch = { x: qx, y: qy, w: qw, h: qh, tool: qTool };
    ctx.shadowColor = 'rgba(126,236,192,0.45)';
    ctx.shadowBlur = 14;
    var qg = ctx.createLinearGradient(qx, qy, qx + qw, qy + qh);
    qg.addColorStop(0, '#c8fae4');
    qg.addColorStop(1, '#92e8c6');
    ctx.fillStyle = qg;
    roundRect(ctx, qx, qy, qw, qh, 16); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#1b3d30';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(qLabel, W * 0.5, qy + qh * 0.5 + 0.5);
    ctx.restore();
  }

  // 2) 底部单层横向可滑动工具托盘（无隐藏页签，一眼全览！）
  var n = L.tools.length;
  var cardW = 74, gap = 8, bh = 64, pad = 18;
  var y = H - 86;
  var contentW = n * cardW + (n - 1) * gap + pad * 2;
  var maxS = Math.max(0, contentW - W);
  var baseStartX = maxS > 0 ? (pad - S.trayScroll) : (W - (n * cardW + (n - 1) * gap)) * 0.5;
  S.ui.trayRect = { x: 0, y: y - 10, w: W, h: bh + 22 };

  ctx.save();
  var bgG = ctx.createLinearGradient(0, y - 18, 0, H);
  bgG.addColorStop(0, 'rgba(24,15,11,0)');
  bgG.addColorStop(0.35, 'rgba(24,15,11,0.62)');
  bgG.addColorStop(1, 'rgba(18,11,8,0.86)');
  ctx.fillStyle = bgG;
  ctx.fillRect(0, y - 18, W, H - y + 18);

  // 裁剪托盘区域并绘制全部工具卡片
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y - 10, W, bh + 18);
  ctx.clip();

  for (var i = 0; i < n; i++) {
    var tool = L.tools[i];
    var x = baseStartX + i * (cardW + gap);
    if (x + cardW < -10 || x > W + 10) continue;

    var on = S.tool === tool;
    var pulsing = S.pulseTool === tool && S.pulseT > 0;
    var dy = on ? -4 : 0;
    S.ui.trayBtns.push({ x: x, y: y + dy, w: cardW, h: bh, tool: tool });

    ctx.save();
    if (on) {
      ctx.shadowColor = 'rgba(255,222,175,0.52)';
      ctx.shadowBlur = 14;
    } else if (pulsing) {
      ctx.shadowColor = 'rgba(130,235,190,0.80)';
      ctx.shadowBlur = 14 + Math.sin(S.t * 10) * 6;
    }

    ctx.fillStyle = on ? 'rgba(255,244,228,0.96)' : 'rgba(42,26,20,0.72)';
    roundRect(ctx, x, y + dy, cardW, bh, 16); ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = pulsing
      ? 'rgba(142,240,196,0.98)'
      : (on ? 'rgba(255,255,255,0.92)' : 'rgba(255,240,228,0.18)');
    ctx.lineWidth = pulsing ? 2.2 : 1;
    roundRect(ctx, x, y + dy, cardW, bh, 16); ctx.stroke();

    // 顶部极细分类色点（暖橙=准备 / 琥珀=清理 / 薄荷=修复，一眼区分不占空间）
    var meta = TOOLS_META[tool];
    var dotColor = meta.tab === 'prep' ? '#f5b878' : (meta.tab === 'repair' ? '#7ce6c4' : '#e8d4b8');
    ctx.fillStyle = dotColor;
    ctx.beginPath(); ctx.arc(x + cardW - 10, y + dy + 10, 2.8, 0, Math.PI * 2); ctx.fill();

    // 本关新解锁工具角标「新」
    if (L.newTools && L.newTools.indexOf(tool) >= 0) {
      ctx.fillStyle = '#f2a858';
      roundRect(ctx, x + 5, y + dy + 5, 17, 13, 6); ctx.fill();
      ctx.fillStyle = '#2c170e';
      ctx.font = '700 8.5px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('新', x + 13.5, y + dy + 12);
    }

    // 工具线性图标
    var ix = x + cardW * 0.5, iy = y + dy + 19;
    ctx.strokeStyle = on ? '#42261b' : '#fff4e8';
    ctx.fillStyle = on ? '#42261b' : '#fff4e8';
    ctx.lineCap = 'round';
    if (tool === 'ring') {
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(ix - 3, iy, 6.5, 5, -0.3, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ix + 3.5, iy + 1); ctx.lineTo(ix + 11, iy + 4); ctx.stroke();
    } else if (tool === 'cotton') {
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ix - 2, iy + 1); ctx.lineTo(ix + 10, iy - 5); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(ix - 4.5, iy + 2, 4.8, 3.6, -0.45, 0, Math.PI * 2); ctx.fill();
    } else if (tool === 'pick') {
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(ix - 9, iy + 5); ctx.lineTo(ix + 8, iy - 5); ctx.stroke();
      ctx.beginPath(); ctx.arc(ix + 9.5, iy - 6, 2.2, 0, Math.PI * 2); ctx.stroke();
    } else if (tool === 'steam') {
      ctx.lineWidth = 1.6;
      roundRect(ctx, ix - 8, iy - 3, 10, 9, 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ix + 4, iy - 2); ctx.lineTo(ix + 10, iy - 5);
      ctx.moveTo(ix + 4, iy + 1); ctx.lineTo(ix + 11, iy + 1);
      ctx.moveTo(ix + 4, iy + 4); ctx.lineTo(ix + 10, iy + 7); ctx.stroke();
    } else if (tool === 'strip') {
      ctx.lineWidth = 1.7;
      roundRect(ctx, ix - 10, iy - 5, 20, 11, 4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ix - 4, iy); ctx.lineTo(ix + 4, iy); ctx.stroke();
    } else if (tool === 'scrubber') {
      ctx.lineWidth = 1.7;
      roundRect(ctx, ix - 7, iy - 6, 14, 7, 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ix, iy + 1); ctx.lineTo(ix, iy + 8); ctx.stroke();
    } else if (tool === 'serum') {
      ctx.lineWidth = 1.7;
      ctx.beginPath(); ctx.moveTo(ix, iy - 8); ctx.quadraticCurveTo(ix + 6, iy + 1, ix, iy + 6);
      ctx.quadraticCurveTo(ix - 6, iy + 1, ix, iy - 8); ctx.stroke();
    } else if (tool === 'roller') {
      ctx.lineWidth = 1.8;
      roundRect(ctx, ix - 9, iy - 6, 18, 7, 3.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ix, iy + 1); ctx.lineTo(ix, iy + 8); ctx.stroke();
    } else {
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(ix - 6, iy + 5); ctx.lineTo(ix + 3, iy - 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ix - 3, iy + 6); ctx.lineTo(ix + 6, iy - 5); ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = on ? '#3a2117' : '#fff6ec';
    ctx.font = '600 11.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(meta.name, x + cardW * 0.5, y + dy + 40);
    ctx.fillStyle = on ? 'rgba(58,33,23,0.68)' : 'rgba(255,244,234,0.62)';
    ctx.font = '9.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(meta.sub, x + cardW * 0.5, y + dy + 54);
    ctx.restore();
  }
  ctx.restore();

  // 如果道具多于一屏，底部画极细的进度滑轨提示“可左右滑动”
  if (maxS > 0) {
    var trackW = 86, trackX = (W - trackW) * 0.5, trackY = H - 14;
    ctx.fillStyle = 'rgba(255,240,228,0.18)';
    roundRect(ctx, trackX, trackY, trackW, 3.5, 2); ctx.fill();
    var thumbW = Math.max(22, trackW * (W / contentW));
    var thumbX = trackX + (trackW - thumbW) * (S.trayScroll / maxS);
    ctx.fillStyle = 'rgba(255,236,214,0.65)';
    roundRect(ctx, thumbX, trackY, thumbW, 3.5, 2); ctx.fill();
  }
  ctx.restore();
}

function drawWashLayer() {
  var w = S.wash; if (!w) return;
  ctx.save();

  // 1. 洁净后透出的水润皮肤层（通过覆盖度自然过渡）
  var cleanAlpha = clamp(w.cov * 1.15, 0, 1);
  if (cleanAlpha > 0.02) {
    ctx.globalAlpha = cleanAlpha;
    ctx.drawImage(skinCleanCanvas, 0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  // 2. 尚未揉洗到的浅暖色待洁面油光层
  if (!w.dry) {
    ctx.drawImage(w.maskCv, 0, 0, W, H);
  }

  // 3. 绵密奶油泡沫
  for (var i = 0; i < w.bubbles.length; i++) {
    var b = w.bubbles[i];
    var fade = clamp(b.life / 0.8, 0, 1);
    var a = b.a * fade;
    ctx.fillStyle = 'rgba(255,253,250,' + a.toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    // 泡沫高光点
    ctx.fillStyle = 'rgba(255,255,255,' + (a * 1.35).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.28, 0, Math.PI * 2); ctx.fill();
  }

  // 4. 温水冲淋 + 拍干收尾：清透弧形水幕自上而下冲净泡沫，露出水光嫩肤！
  if (w.dry) {
    var prog = clamp(w.dryT / 1.1, 0, 1);
    var sweepY = -100 + prog * (H + 220);
    // 冲淋水幕弧形清透水膜
    var waterG = ctx.createLinearGradient(0, sweepY - 130, 0, sweepY + 40);
    waterG.addColorStop(0, 'rgba(215,248,255,0)');
    waterG.addColorStop(0.55, 'rgba(220,250,255,0.28)');
    waterG.addColorStop(0.88, 'rgba(255,255,255,0.52)');
    waterG.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = waterG;
    ctx.beginPath();
    ctx.moveTo(0, sweepY - 130);
    ctx.lineTo(W, sweepY - 130);
    ctx.lineTo(W, sweepY + 12);
    ctx.quadraticCurveTo(W * 0.5, sweepY + 42, 0, sweepY + 12);
    ctx.closePath();
    ctx.fill();

    // 水幕前缘晶莹细水珠
    for (var wd = 0; wd < 9; wd++) {
      var wdx = (wd + 0.5) * (W / 9) + Math.sin(S.t * 9 + wd) * 6;
      var wdy = sweepY + 14 + Math.sin(wd * 1.4) * 10;
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath(); ctx.ellipse(wdx, wdy, 2.2, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 洗脸指尖柔光圈
  if (S.pointer.seen && !w.dry) {
    ctx.strokeStyle = S.pointer.down ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.30)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(S.tip.x, S.tip.y, S.pointer.down ? 24 : 18, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

function drawTitle() {
  var save = loadSave();

  // 温暖 SPA 奶油柔光背景
  var bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#3a241c');
  bg.addColorStop(0.45, '#2b1a14');
  bg.addColorStop(1, '#1a100c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 柔光氛围光斑
  var rg = ctx.createRadialGradient(W * 0.5, 220, 10, W * 0.5, 220, 290);
  rg.addColorStop(0, 'rgba(248,196,162,0.28)');
  rg.addColorStop(0.6, 'rgba(232,164,132,0.08)');
  rg.addColorStop(1, 'rgba(232,164,132,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);

  // 浮动微光粒子
  for (var p = 0; p < 14; p++) {
    var px = (p * 73 + S.t * 8 * (p % 2 ? 1 : -1) + W * 4) % W;
    var py = (p * 119 - S.t * 10 + H * 4) % H;
    var pa = 0.08 + 0.08 * Math.sin(S.t * 2 + p);
    ctx.fillStyle = 'rgba(255,236,216,' + pa.toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(px, py, 2 + (p % 3) * 1.5, 0, Math.PI * 2); ctx.fill();
  }

  ctx.save();
  ctx.textAlign = 'center';

  // 顶部小标签
  ctx.fillStyle = 'rgba(255,232,214,0.16)';
  roundRect(ctx, W * 0.5 - 74, 52, 148, 25, 12.5); ctx.fill();
  ctx.fillStyle = '#f8d7b6';
  ctx.font = '500 11.5px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('沉浸式 ASMR 轻疗愈', W * 0.5, 68.5);

  // 主标题
  ctx.fillStyle = '#fff3e6';
  ctx.font = '700 38px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('肌肤护理', W * 0.5, 124);

  ctx.fillStyle = 'rgba(255,232,214,0.68)';
  ctx.font = '13px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('慢一点，温柔地照顾好他的每一寸肌肤', W * 0.5, 154);

  // 开始护理主按钮
  var bw = 212, bh = 48, bx = (W - bw) * 0.5, by = 180;
  S.ui.titlePlay = { x: bx, y: by, w: bw, h: bh };
  var pulse = 0.5 + 0.5 * Math.sin(S.t * 2.4);
  ctx.save();
  ctx.shadowColor = 'rgba(247,212,158,0.45)';
  ctx.shadowBlur = 16 + pulse * 8;
  var btnG = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
  btnG.addColorStop(0, '#fae0b4');
  btnG.addColorStop(1, '#ecc086');
  ctx.fillStyle = btnG;
  roundRect(ctx, bx, by, bw, bh, 24); ctx.fill();
  ctx.restore();

  var nextIdx = getNextPlayableLevel(save);
  var clearedCnt = getClearedCount(save);
  var endlessOpen = isEndlessUnlocked(save);

  ctx.fillStyle = '#382016';
  ctx.font = '600 16px "PingFang SC","Microsoft YaHei",sans-serif';
  var mainBtnLabel = nextIdx === 0
    ? '开始第 1 关护理'
    : (nextIdx > 0 ? ('继续第 ' + LEVELS[nextIdx].id + ' 关护理') : '🎲 接诊随机客人');
  ctx.fillText(mainBtnLabel, W * 0.5, by + 30);

  // 选关标题 + 可点击「🏆 完美标本馆」入口胶囊
  var perfCnt = getPerfectCollectionCount(save);
  var cLabel = '🏆 完美标本馆 ' + perfCnt + '/9 ›';
  ctx.font = '600 11px "PingFang SC","Microsoft YaHei",sans-serif';
  var cpW = ctx.measureText(cLabel).width + 22, cpH = 22;
  var cpX = W * 0.5 + 8, cpY = 242;
  S.ui.titleCollection = { x: cpX, y: cpY, w: cpW, h: cpH };
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,232,214,0.56)';
  ctx.fillText('逐关解锁 ' + clearedCnt + '/' + LEVELS.length, W * 0.5 - 2, 256);

  ctx.fillStyle = 'rgba(248,214,132,0.16)';
  roundRect(ctx, cpX, cpY, cpW, cpH, 11); ctx.fill();
  ctx.strokeStyle = 'rgba(248,214,132,0.45)';
  ctx.lineWidth = 1;
  roundRect(ctx, cpX, cpY, cpW, cpH, 11); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fae0a2';
  ctx.fillText(cLabel, cpX + cpW * 0.5, cpY + 15);

  // 8 关精美选关卡片（2列×4行，带解锁锁态、待挑战高亮、星级、工具数）
  S.ui.titleLevels = [];
  var cols = 2, cardW = 164, cardH = 74, gapX = 12, gapY = 9;
  var totalW = cardW * 2 + gapX;
  var startX = (W - totalW) * 0.5;
  var startY = 272;

  for (var i = 0; i < LEVELS.length; i++) {
    var L = LEVELS[i];
    var col = i % cols, row = Math.floor(i / cols);
    var cx = startX + col * (cardW + gapX);
    var cy = startY + row * (cardH + gapY);
    S.ui.titleLevels.push({ x: cx, y: cy, w: cardW, h: cardH, idx: i });

    var unlocked = isLevelUnlocked(i, save);
    var isCurrent = i === nextIdx;
    var isCombo = L.id >= 7;

    if (!unlocked) {
      ctx.fillStyle = 'rgba(255,244,234,0.032)';
      roundRect(ctx, cx, cy, cardW, cardH, 14); ctx.fill();
      ctx.strokeStyle = 'rgba(255,236,218,0.08)';
      ctx.lineWidth = 1;
      roundRect(ctx, cx, cy, cardW, cardH, 14); ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,232,214,0.30)';
      ctx.font = '600 10px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('0' + L.id + ' · ' + L.areaTag, cx + 11, cy + 18);

      ctx.fillStyle = 'rgba(255,240,226,0.40)';
      ctx.font = '600 14px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('🔒 ' + L.name, cx + 11, cy + 40);

      ctx.fillStyle = 'rgba(255,232,214,0.28)';
      ctx.font = '10px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('通关第 ' + LEVELS[i - 1].id + ' 关解锁', cx + 11, cy + 60);
      continue;
    }

    ctx.fillStyle = isCurrent
      ? 'rgba(250,218,168,0.16)'
      : (isCombo ? 'rgba(248,214,166,0.11)' : 'rgba(255,244,234,0.08)');
    roundRect(ctx, cx, cy, cardW, cardH, 14); ctx.fill();
    ctx.strokeStyle = isCurrent
      ? 'rgba(250,218,162,0.68)'
      : (isCombo ? 'rgba(248,214,166,0.30)' : 'rgba(255,236,218,0.18)');
    ctx.lineWidth = isCurrent ? 1.5 : 1;
    roundRect(ctx, cx, cy, cardW, cardH, 14); ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = isCurrent ? '#fde0aa' : (isCombo ? 'rgba(252,220,168,0.90)' : 'rgba(247,214,166,0.72)');
    ctx.font = '600 10px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('0' + L.id + ' · ' + L.areaTag, cx + 11, cy + 18);

    if (isCurrent) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fae0a8';
      ctx.font = '700 9.5px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('待挑战', cx + cardW - 11, cy + 18);
      ctx.textAlign = 'left';
    }

    ctx.fillStyle = '#fff4e8';
    ctx.font = '600 14.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(L.name, cx + 11, cy + 39);

    // 星级显示
    var st = save.stars[L.id] || 0;
    var starStr = '';
    for (var s = 0; s < 3; s++) starStr += (s < st ? '★' : '☆');
    ctx.fillStyle = st > 0 ? '#f6cf86' : 'rgba(255,232,214,0.28)';
    ctx.font = '11.5px sans-serif';
    ctx.fillText(starStr, cx + 11, cy + 60);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,232,214,0.50)';
    ctx.font = '10px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(L.tools.length + '具 · ' + L.targets.length + '处', cx + cardW - 11, cy + 59);
  }

  // 无尽随机客人盲盒卡片（通关全部 8 关后解锁！）
  var ex = startX, ey = startY + 4 * cardH + 3 * gapY + 14, ew = totalW, eh = 56;
  S.ui.titleEndless = { x: ex, y: ey, w: ew, h: eh };
  if (endlessOpen) {
    var eg = ctx.createLinearGradient(ex, ey, ex + ew, ey + eh);
    eg.addColorStop(0, 'rgba(130,235,192,0.20)');
    eg.addColorStop(1, 'rgba(246,207,134,0.18)');
    ctx.fillStyle = eg;
    roundRect(ctx, ex, ey, ew, eh, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(146,238,198,0.52)';
    ctx.lineWidth = 1.3;
    roundRect(ctx, ex, ey, ew, eh, 16); ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#aef6da';
    ctx.font = '700 14.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('🎲 随机棘手客人 · 无尽盲盒', ex + 16, ey + 24);
    ctx.fillStyle = 'rgba(255,240,226,0.72)';
    ctx.font = '11px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('随机部位 + 5~7 处棘手皮肤问题组合', ex + 16, ey + 43);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(174,246,218,0.92)';
    ctx.font = '600 11px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(save.endlessCount ? ('已接待 ' + save.endlessCount + ' 位 ›') : '已解锁 · 开诊 ›', ex + ew - 14, ey + 32);
  } else {
    ctx.fillStyle = 'rgba(255,244,234,0.035)';
    roundRect(ctx, ex, ey, ew, eh, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,236,218,0.11)';
    ctx.lineWidth = 1;
    roundRect(ctx, ex, ey, ew, eh, 16); ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,236,218,0.44)';
    ctx.font = '700 14px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('🔒 随机棘手客人 · 无尽盲盒', ex + 16, ey + 24);
    ctx.fillStyle = 'rgba(255,232,214,0.32)';
    ctx.font = '11px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('通关全部 8 关体验关后自动解锁', ex + 16, ey + 43);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(246,207,134,0.52)';
    ctx.font = '600 11px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('进度 ' + clearedCnt + '/' + LEVELS.length, ex + ew - 14, ey + 32);
  }

  // SPA 环境白噪音开关胶囊
  var ambOn = Audio.isAmbientOn();
  var aw = 186, ah = 30, ax = (W - aw) * 0.5, ay = ey + eh + 16;
  S.ui.titleAmbient = { x: ax, y: ay, w: aw, h: ah };
  ctx.fillStyle = ambOn ? 'rgba(142,236,196,0.14)' : 'rgba(255,240,226,0.07)';
  roundRect(ctx, ax, ay, aw, ah, 15); ctx.fill();
  ctx.strokeStyle = ambOn ? 'rgba(142,236,196,0.38)' : 'rgba(255,240,226,0.16)';
  ctx.lineWidth = 1;
  roundRect(ctx, ax, ay, aw, ah, 15); ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = ambOn ? '#b8f4dc' : 'rgba(255,232,214,0.52)';
  ctx.font = '500 11.5px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(ambOn ? '🌿 SPA 轻柔环境音：已开启' : '🌿 SPA 轻柔环境音：已关闭', W * 0.5, ay + 19);

  // 点击未解锁关卡时的轻柔提示浮窗
  if (S.titleToast && S.titleToastT > 0) {
    var ta = clamp(S.titleToastT * 1.4, 0, 1);
    ctx.save();
    ctx.globalAlpha = ta;
    ctx.font = '600 11.5px "PingFang SC","Microsoft YaHei",sans-serif';
    var tw = Math.min(W - 36, ctx.measureText(S.titleToast).width + 28);
    var tx = (W - tw) * 0.5, ty = H - 72;
    ctx.fillStyle = 'rgba(46,26,18,0.94)';
    roundRect(ctx, tx, ty, tw, 30, 15); ctx.fill();
    ctx.strokeStyle = 'rgba(246,207,134,0.52)';
    ctx.lineWidth = 1;
    roundRect(ctx, tx, ty, tw, 30, 15); ctx.stroke();
    ctx.fillStyle = '#fae0b4';
    ctx.textAlign = 'center';
    ctx.fillText(S.titleToast, W * 0.5, ty + 19);
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(255,232,214,0.34)';
  ctx.font = '10.5px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('戴上耳机体验更沉浸的 ASMR 轻疗愈', W * 0.5, H - 28);
  ctx.restore();
}

var SPECIMEN_CATALOG = [
  { type: 'hair',            name: '眉边杂毛',   lv: '第1关' },
  { type: 'pore_cluster',    name: '鼻梁黑头群', lv: '第2关' },
  { type: 'giant_blackhead', name: '陈年黑头栓', lv: '第2关' },
  { type: 'pimple',          name: '成熟爆浆痘', lv: '第3关' },
  { type: 'underhair',       name: '皮下卷曲毛', lv: '第4关' },
  { type: 'sebum_patch',     name: '表层油脂带', lv: '第5关' },
  { type: 'dryskin',         name: '干裂死皮',   lv: '第5关' },
  { type: 'milia',           name: '眼周脂肪粒', lv: '第6关' },
  { type: 'blackhead',       name: '顽固黑头',   lv: '第6关' }
];

function drawSpecimenIcon(type, scale) {
  ctx.save();
  if (scale) ctx.scale(scale, scale);
  if (type === 'underhair') {
    ctx.strokeStyle = '#33221a'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    ctx.beginPath();
    for (var a = 0; a < 14; a++) {
      var ang = a * 0.65, rad = 2 + a * 0.72;
      var px = Math.cos(ang) * rad, py = Math.sin(ang) * rad * 0.75;
      if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (type === 'hair') {
    ctx.strokeStyle = '#2d1d16'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-10, 8); ctx.quadraticCurveTo(-2, -6, 11, -9); ctx.stroke();
    ctx.fillStyle = 'rgba(246,232,212,0.92)'; ctx.strokeStyle = '#b4947a'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.ellipse(-10, 8, 3.2, 2.2, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (type === 'giant_blackhead' || type === 'blackhead') {
    var big = type === 'giant_blackhead';
    ctx.fillStyle = '#e8cc92';
    ctx.beginPath(); ctx.ellipse(0, 2, big ? 4.8 : 3.6, big ? 10 : 7.5, 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3d261c';
    ctx.beginPath(); ctx.arc(2.2, -5.5, big ? 4.2 : 3.2, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'pimple') {
    ctx.fillStyle = '#f8e6bd'; ctx.strokeStyle = '#d4b47c'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, 6.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-2, -2, 2, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'milia') {
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#d6c8bc'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, 5.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(-1.8, -1.8, 1.8, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'pore_cluster') {
    ctx.fillStyle = '#f6efe5'; ctx.strokeStyle = '#cabaa8'; ctx.lineWidth = 1;
    roundRect(ctx, -13, -6, 26, 13, 5); ctx.fill(); ctx.stroke();
    for (var sp = -8; sp <= 8; sp += 4) {
      ctx.strokeStyle = '#e2c48c'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(sp, 1); ctx.lineTo(sp, -5); ctx.stroke();
      ctx.fillStyle = '#472e22'; ctx.beginPath(); ctx.arc(sp, 1.5, 1.4, 0, Math.PI * 2); ctx.fill();
    }
  } else if (type === 'dryskin') {
    ctx.fillStyle = 'rgba(246,236,224,0.92)'; ctx.strokeStyle = '#cfbda8'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-8, 4); ctx.quadraticCurveTo(0, -10, 9, -2); ctx.quadraticCurveTo(3, 8, -8, 4); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillStyle = '#f2e4c4';
    ctx.beginPath(); ctx.arc(-3, 1, 4, 0, Math.PI * 2); ctx.arc(3, -1, 4.5, 0, Math.PI * 2); ctx.arc(0, 4, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawCollectionModal() {
  var save = loadSave();
  var pmap = save.perfectTypes || {};
  var got = getPerfectCollectionCount(save);

  ctx.save();
  ctx.fillStyle = 'rgba(18,10,6,0.78)';
  ctx.fillRect(0, 0, W, H);

  var cw = W - 36, ch = 536, cx0 = 18, cy0 = (H - ch) * 0.5;
  S.ui.collectionCard = { x: cx0, y: cy0, w: cw, h: ch };

  var bgG = ctx.createLinearGradient(cx0, cy0, cx0, cy0 + ch);
  bgG.addColorStop(0, '#fffaf4');
  bgG.addColorStop(1, '#f4ebe0');
  ctx.fillStyle = bgG;
  roundRect(ctx, cx0, cy0, cw, ch, 26); ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#3a2119';
  ctx.font = '700 20px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('🏆 白瓷标本收藏馆', W * 0.5, cy0 + 38);

  ctx.fillStyle = '#8b6856';
  ctx.font = '11.5px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('温柔清理不扯断即可点亮完整标本（' + got + ' / 9）', W * 0.5, cy0 + 62);

  // 3×3 白瓷展格
  var cols = 3, gap = 10, pad = 18;
  var tileW = (cw - pad * 2 - gap * 2) / 3;
  var tileH = 118;
  var gx0 = cx0 + pad, gy0 = cy0 + 82;

  for (var i = 0; i < SPECIMEN_CATALOG.length; i++) {
    var sp = SPECIMEN_CATALOG[i];
    var col = i % cols, row = Math.floor(i / cols);
    var tx = gx0 + col * (tileW + gap);
    var ty = gy0 + row * (tileH + gap);
    var cnt = pmap[sp.type] || 0;
    var has = cnt > 0;

    ctx.save();
    ctx.fillStyle = has ? '#ffffff' : 'rgba(150,122,102,0.10)';
    roundRect(ctx, tx, ty, tileW, tileH, 16); ctx.fill();
    ctx.strokeStyle = has ? 'rgba(232,174,78,0.68)' : 'rgba(150,122,102,0.20)';
    ctx.lineWidth = has ? 1.5 : 1;
    roundRect(ctx, tx, ty, tileW, tileH, 16); ctx.stroke();

    if (has) {
      var halo = ctx.createRadialGradient(tx + tileW * 0.5, ty + 44, 2, tx + tileW * 0.5, ty + 44, 26);
      halo.addColorStop(0, 'rgba(248,214,132,0.34)');
      halo.addColorStop(1, 'rgba(248,214,132,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(tx + tileW * 0.5, ty + 44, 26, 0, Math.PI * 2); ctx.fill();

      ctx.save();
      ctx.translate(tx + tileW * 0.5, ty + 44);
      drawSpecimenIcon(sp.type, 1.22);
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(138,108,88,0.35)';
      ctx.font = '700 22px sans-serif';
      ctx.fillText('?', tx + tileW * 0.5, ty + 52);
    }

    ctx.fillStyle = has ? '#3d241a' : 'rgba(102,76,62,0.58)';
    ctx.font = '600 11.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(sp.name, tx + tileW * 0.5, ty + 88);

    ctx.fillStyle = has ? '#d49032' : 'rgba(138,108,88,0.52)';
    ctx.font = '600 9.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(has ? ('✨ 已收 ' + cnt + ' 件') : (sp.lv + '出现'), tx + tileW * 0.5, ty + 106);
    ctx.restore();
  }

  // 底部关闭按钮
  var bW = 164, bH = 42, bX = (W - bW) * 0.5, bY = cy0 + ch - 56;
  S.ui.collectionClose = { x: bX, y: bY, w: bW, h: bH };
  ctx.fillStyle = '#efc086';
  roundRect(ctx, bX, bY, bW, bH, 21); ctx.fill();
  ctx.fillStyle = '#3a2119';
  ctx.font = '600 14.5px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('返回选关', W * 0.5, bY + 26);

  ctx.restore();
}

function drawTrophyTray(tx, ty, tw, th, animT) {
  ctx.save();
  // 白瓷托盘外阴影与瓷质底色
  ctx.shadowColor = 'rgba(72,44,30,0.14)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  var dishG = ctx.createLinearGradient(tx, ty, tx, ty + th);
  dishG.addColorStop(0, '#ffffff');
  dishG.addColorStop(0.55, '#faf6f0');
  dishG.addColorStop(1, '#ede4d8');
  ctx.fillStyle = dishG;
  roundRect(ctx, tx, ty, tw, th, 22); ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

  // 白瓷内凹边缘高光
  ctx.strokeStyle = 'rgba(180,152,130,0.34)';
  ctx.lineWidth = 1.2;
  roundRect(ctx, tx + 4, ty + 4, tw - 8, th - 8, 18); ctx.stroke();

  // 左上角极简标签
  var items = S.trophies || [];
  var intactTotal = 0;
  for (var ic = 0; ic < items.length; ic++) if (items[ic].intact !== false) intactTotal++;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#8b6856';
  ctx.font = '600 10.5px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('🫧 白瓷战利品盘 · 完整 ' + intactTotal + '/' + items.length + ' 件', tx + 14, ty + 19);

  if (!items.length) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(139,104,86,0.5)';
    ctx.font = '11px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('本关已温柔护理完成～', tx + tw * 0.5, ty + th * 0.62);
    ctx.restore();
    return;
  }

  var n = Math.min(items.length, 7);
  var slotW = (tw - 28) / n;
  var cy = ty + 55;

  for (var i = 0; i < n; i++) {
    var it = items[i];
    var isIntact = it.intact !== false;
    var cx = tx + 14 + slotW * (i + 0.5);
    var pop = clamp((animT - i * 0.08) * 2.2, 0, 1);
    if (pop <= 0) continue;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);

    // 完整标本：柔和暖金光晕；残缺标本：淡灰底
    if (isIntact) {
      var halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
      halo.addColorStop(0, 'rgba(248,214,132,0.34)');
      halo.addColorStop(1, 'rgba(248,214,132,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
    }

    // 柔和托盘投影
    ctx.fillStyle = 'rgba(110,76,56,0.12)';
    ctx.beginPath(); ctx.ellipse(0, 12, 11, 3.5, 0, 0, Math.PI * 2); ctx.fill();

    if (!isIntact) {
      // 暴力清理导致的「断裂/碎裂残缺」造型
      ctx.strokeStyle = '#6c5246';
      ctx.fillStyle = '#c8ae88';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      if (it.type === 'hair' || it.type === 'underhair') {
        // 扯断的两截短毛
        ctx.beginPath(); ctx.moveTo(-10, 5); ctx.lineTo(-2, -1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(3, 4); ctx.lineTo(10, -4); ctx.stroke();
      } else {
        // 碎裂的残块
        ctx.beginPath(); ctx.arc(-4, 2, 3.4, 0, Math.PI * 2); ctx.arc(4, -2, 2.8, 0, Math.PI * 2); ctx.arc(2, 5, 2.2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (it.type === 'underhair') {
      // 蜷曲皮下卷毛
      ctx.strokeStyle = '#33221a';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (var a = 0; a < 14; a++) {
        var ang = a * 0.65;
        var rad = 2 + a * 0.72;
        var px = Math.cos(ang) * rad, py = Math.sin(ang) * rad * 0.75;
        if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else if (it.type === 'hair') {
      // 细长柔弯杂毛 + 透明毛囊根
      ctx.strokeStyle = '#2d1d16';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, 8);
      ctx.quadraticCurveTo(-2, -6, 11, -9);
      ctx.stroke();
      ctx.fillStyle = 'rgba(246,232,212,0.92)';
      ctx.strokeStyle = '#b4947a';
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse(-10, 8, 3.2, 2.2, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (it.type === 'giant_blackhead' || it.type === 'blackhead') {
      // 黑头栓（深棕顶端 + 浅金蜡质柱根）
      var big = it.type === 'giant_blackhead';
      ctx.fillStyle = '#e8cc92';
      ctx.beginPath();
      ctx.ellipse(0, 2, big ? 4.8 : 3.6, big ? 10 : 7.5, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3d261c';
      ctx.beginPath();
      ctx.arc(2.2, -5.5, big ? 4.2 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (it.type === 'pimple') {
      if (it.state === 'inflamed') {
        ctx.fillStyle = '#7cdbb8';
        ctx.beginPath(); ctx.ellipse(0, 0, 7, 4.5, -0.4, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = '#f8e6bd';
        ctx.strokeStyle = '#d4b47c';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(0, 0, 6.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(-2, -2, 2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (it.type === 'milia') {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#d6c8bc';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, 5.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(-1.8, -1.8, 1.8, 0, Math.PI * 2); ctx.fill();
    } else if (it.type === 'pore_cluster') {
      ctx.fillStyle = '#f6efe5';
      ctx.strokeStyle = '#cabaa8';
      ctx.lineWidth = 1;
      roundRect(ctx, -13, -6, 26, 13, 5); ctx.fill(); ctx.stroke();
      for (var sp = -8; sp <= 8; sp += 4) {
        ctx.strokeStyle = '#e2c48c'; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(sp, 1); ctx.lineTo(sp, -5); ctx.stroke();
        ctx.fillStyle = '#472e22';
        ctx.beginPath(); ctx.arc(sp, 1.5, 1.4, 0, Math.PI * 2); ctx.fill();
      }
    } else if (it.type === 'dryskin') {
      ctx.fillStyle = 'rgba(246,236,224,0.92)';
      ctx.strokeStyle = '#cfbda8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-8, 4); ctx.quadraticCurveTo(0, -10, 9, -2); ctx.quadraticCurveTo(3, 8, -8, 4);
      ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = '#f2e4c4';
      ctx.beginPath(); ctx.arc(-3, 1, 4, 0, Math.PI * 2); ctx.arc(3, -1, 4.5, 0, Math.PI * 2); ctx.arc(0, 4, 3.2, 0, Math.PI * 2); ctx.fill();
    }

    // 底部极简完整度小徽标（金「完」/ 橘「断」）
    ctx.fillStyle = isIntact ? '#e8aa46' : '#d67862';
    ctx.font = '700 8.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isIntact ? '完' : '断', 0, 27);
    ctx.restore();
  }
  ctx.restore();
}

function drawResult() {
  var m = S.result, t = smoothstep(0, 1, S.resultT);
  ctx.save();
  ctx.fillStyle = 'rgba(24,14,10,' + (0.72 * t).toFixed(3) + ')';
  ctx.fillRect(0, 0, W, H);

  var cw = W - 40, cx0 = 20, ch = 674;
  var cy0 = lerp(142, 84, t);

  ctx.fillStyle = 'rgba(252,246,240,0.98)';
  roundRect(ctx, cx0, cy0, cw, ch, 26); ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#3a2119';
  ctx.font = '700 21px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(S.customLevel ? '随机客人护理完成' : '护理完成', W * 0.5, cy0 + 36);

  var starStr = '';
  for (var s = 0; s < 3; s++) starStr += (s < m.stars ? '★ ' : '☆ ');
  ctx.fillStyle = '#e5a446';
  ctx.font = '21px sans-serif';
  ctx.fillText(starStr.trim(), W * 0.5, cy0 + 64);

  // 互动「护理前 vs 护理后」镜面左右滑动对比窗
  var cmpX = cx0 + 18, cmpY = cy0 + 76, cmpW = cw - 36, cmpH = 148;
  S.ui.compareRect = { x: cmpX, y: cmpY, w: cmpW, h: cmpH };
  var splitX = cmpX + cmpW * S.compareSplit;

  ctx.save();
  roundRect(ctx, cmpX, cmpY, cmpW, cmpH, 16);
  ctx.clip();
  if (afterCanvas.width) {
    ctx.drawImage(afterCanvas, 0, 260 * DPR, W * DPR, 360 * DPR, cmpX, cmpY, cmpW, cmpH);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(cmpX, cmpY, splitX - cmpX, cmpH);
  ctx.clip();
  if (beforeCanvas.width) {
    ctx.drawImage(beforeCanvas, 0, 260 * DPR, W * DPR, 360 * DPR, cmpX, cmpY, cmpW, cmpH);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,250,242,0.92)';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(splitX, cmpY); ctx.lineTo(splitX, cmpY + cmpH); ctx.stroke();

  ctx.fillStyle = '#fff8ee';
  ctx.shadowColor = 'rgba(30,15,8,0.35)';
  ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.arc(splitX, cmpY + cmpH * 0.5, 13, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#5c3c2e';
  ctx.font = '700 10px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('⇄', splitX, cmpY + cmpH * 0.5 + 0.5);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(34,20,14,0.58)';
  roundRect(ctx, cmpX + 8, cmpY + 8, 52, 20, 10); ctx.fill();
  roundRect(ctx, cmpX + cmpW - 60, cmpY + 8, 52, 20, 10); ctx.fill();
  ctx.fillStyle = '#fff6ec';
  ctx.font = '600 10px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('护理前', cmpX + 34, cmpY + 21);
  ctx.fillText('护理后', cmpX + cmpW - 34, cmpY + 21);
  ctx.restore();

  // 白瓷战利品盘（展示本次清理出的所有战利品！）
  drawTrophyTray(cx0 + 18, cy0 + 236, cw - 36, 94, t);

  // 三项指标
  var rows = [
    { k: '标本完整度', v: m.clean, c: '#65b38c' },
    { k: '客户舒适度', v: m.comfort, c: '#669cc2' },
    { k: '综合满意度', v: m.mood, c: '#e09a52' }
  ];
  for (var i = 0; i < rows.length; i++) {
    var ry = cy0 + 356 + i * 42;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#4a2e23';
    ctx.font = '600 12.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(rows[i].k, cx0 + 22, ry);

    var bx = cx0 + 22, by = ry + 8, bw = cw - 90, bh = 8;
    ctx.fillStyle = 'rgba(58,33,25,0.09)';
    roundRect(ctx, bx, by, bw, bh, 4); ctx.fill();
    var vw = bw * (rows[i].v / 100) * t;
    if (vw > 1) {
      ctx.fillStyle = rows[i].c;
      roundRect(ctx, bx, by, vw, bh, 4); ctx.fill();
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#3a2119';
    ctx.font = '700 14px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(Math.round(rows[i].v * t) + '%', cx0 + cw - 22, ry + 16);
  }

  // 男朋友结语气泡
  ctx.fillStyle = 'rgba(240,226,212,0.55)';
  roundRect(ctx, cx0 + 18, cy0 + 492, cw - 36, 56, 14); ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4d3024';
  ctx.font = '12.5px "PingFang SC","Microsoft YaHei",sans-serif';
  wrapText(m.reaction, W * 0.5, cy0 + 515, cw - 64, 19);

  // 按钮
  var by2 = cy0 + ch - 62;
  var hasNext = S.level < LEVELS.length - 1;
  var bNext = { x: cx0 + 18, y: by2, w: (cw - 48) * 0.58, h: 44 };
  var bHome = { x: bNext.x + bNext.w + 12, y: by2, w: (cw - 48) * 0.42, h: 44 };
  S.ui.resultNext = bNext;
  S.ui.resultHome = bHome;
  S.ui.resultReplay = null;

  var goEndlessBtn = S.customLevel || !hasNext;
  ctx.fillStyle = goEndlessBtn ? '#9eead0' : '#efc086';
  roundRect(ctx, bNext.x, bNext.y, bNext.w, bNext.h, 22); ctx.fill();
  ctx.fillStyle = goEndlessBtn ? '#1c3e30' : '#3a2119';
  ctx.font = '600 15px "PingFang SC","Microsoft YaHei",sans-serif';
  var nextLabel = S.customLevel ? '下一位随机客人' : (hasNext ? '下一关护理' : '🎲 进入无尽盲盒');
  ctx.fillText(nextLabel, bNext.x + bNext.w * 0.5, bNext.y + 27);

  ctx.strokeStyle = 'rgba(58,33,25,0.28)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, bHome.x, bHome.y, bHome.w, bHome.h, 22); ctx.stroke();
  ctx.fillStyle = '#5c3c2e';
  ctx.fillText('选关目录', bHome.x + bHome.w * 0.5, bHome.y + 27);

  ctx.restore();
}

function wrapText(text, cx, y, maxW, lh) {
  var noLead = '，。！？、；：」』～…';
  var line = '', lines = [];
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    var test = line + ch;
    if (ctx.measureText(test).width > maxW && line) {
      if (noLead.indexOf(ch) >= 0) {
        lines.push(test);
        line = '';
      } else {
        lines.push(line);
        line = ch;
      }
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  for (var j = 0; j < lines.length; j++) {
    ctx.fillText(lines[j], cx, y + j * lh);
  }
}

/* ============================================================================
   13. 特效绘制（飞出物、粒子、星光、治愈飘字）
   ========================================================================== */
function drawEffects() {
  // 粒子
  for (var i = 0; i < S.particles.length; i++) {
    var p = S.particles[i];
    ctx.save();
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 飞出的毛发/黑头
  for (var j = 0; j < S.flying.length; j++) {
    var f = S.flying[j];
    ctx.save();
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    if (f.kind === 'plug') {
      ctx.fillStyle = '#edd5a4';
      ctx.beginPath(); ctx.ellipse(0, 0, f.r * 1.4, f.r * 0.85, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3c291f';
      ctx.beginPath(); ctx.arc(f.r * 0.9, 0, f.r * 0.65, 0, Math.PI * 2); ctx.fill();
    } else if (f.kind === 'giant_plug') {
      ctx.fillStyle = '#e6ca92';
      ctx.beginPath(); ctx.ellipse(-2, 0, f.r * 2.1, f.r * 0.9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2b1b13';
      ctx.beginPath(); ctx.arc(f.r * 1.4, 0, f.r * 0.78, 0, Math.PI * 2); ctx.fill();
    } else if (f.kind === 'pearl') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 0, f.r, 0, Math.PI * 2); ctx.fill();
    } else if (f.kind === 'flake') {
      ctx.fillStyle = 'rgba(255,244,234,0.72)';
      ctx.beginPath(); ctx.ellipse(0, 0, f.r * 1.2, f.r * 0.6, 0.3, 0, Math.PI * 2); ctx.fill();
    } else if (f.kind === 'root') {
      var rbg = ctx.createRadialGradient(-f.r * 0.3, -f.r * 0.3, 0.5, 0, 0, f.r * 1.3);
      rbg.addColorStop(0, '#ffffff');
      rbg.addColorStop(0.65, '#f6e6c2');
      rbg.addColorStop(1, '#d4b886');
      ctx.fillStyle = rbg;
      ctx.beginPath(); ctx.ellipse(0, 0, f.r * 0.95, f.r * 1.25, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = '#332018';
      ctx.lineWidth = f.width * 0.85;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(f.gx * f.len * 0.6, f.gy * f.len * 0.6); ctx.stroke();
      ctx.fillStyle = '#fff5ea';
      ctx.beginPath(); ctx.arc(0, 0, f.width * 0.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // 洁净小星光
  for (var k = 0; k < S.sparkles.length; k++) {
    var sp = S.sparkles[k];
    var s = Math.sin(sp.life * Math.PI) * sp.r;
    if (s < 0.3) continue;
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.fillStyle = 'rgba(255,252,240,' + (sp.life * 0.9).toFixed(3) + ')';
    ctx.beginPath();
    ctx.moveTo(0, -s * 2); ctx.quadraticCurveTo(0, 0, s * 2, 0);
    ctx.quadraticCurveTo(0, 0, 0, s * 2); ctx.quadraticCurveTo(0, 0, -s * 2, 0);
    ctx.quadraticCurveTo(0, 0, 0, -s * 2);
    ctx.fill();
    ctx.restore();
  }

  // 飘字
  for (var m = 0; m < S.floats.length; m++) {
    var fl = S.floats[m];
    ctx.save();
    ctx.globalAlpha = clamp(fl.life * 1.3, 0, 1);
    ctx.font = '600 13.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(42,20,12,0.55)';
    ctx.shadowBlur = 6;
    ctx.fillStyle = fl.color;
    ctx.fillText(fl.text, fl.x, fl.y);
    ctx.restore();
  }
}

/* ============================================================================
   14. 主循环与自适应画布
   ========================================================================== */
function fit() {
  var s = Math.min(window.innerWidth / W, window.innerHeight / H);
  S.scale = s;
  cv.width = Math.round(W * DPR);
  cv.height = Math.round(H * DPR);
  cv.style.width = (W * s) + 'px';
  cv.style.height = (H * s) + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', fit);
window.addEventListener('orientationchange', fit);

cv.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  try { cv.setPointerCapture(e.pointerId); } catch (err) {}
  onDown(toLogical(e));
}, { passive: false });
cv.addEventListener('pointermove', function (e) {
  onMove(toLogical(e));
}, { passive: true });
cv.addEventListener('pointerup', function (e) {
  e.preventDefault(); release();
}, { passive: false });
cv.addEventListener('pointercancel', release, { passive: true });
cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

/* ---------------------------------------------------------------- 美容微距放大镜（防手指遮挡） */
var loupeAlpha = 0, loupeSide = 1; // 1 = 右上, -1 = 左上
function drawMacroLoupe(dt) {
  var show = (S.phase === 'play') && (S.holding >= 0 || (S.pointer.type === 'touch' && S.pointer.down));
  loupeAlpha += ((show ? 1 : 0) - loupeAlpha) * Math.min(1, (dt || 0.016) * 14);
  if (loupeAlpha < 0.02) return;

  var h = S.holding >= 0 ? S.hairs[S.holding] : null;
  var fx = h ? h.x : S.tip.x;
  var fy = h ? h.y : S.tip.y;
  var targetSide = fx < W * 0.5 ? 1 : -1;
  loupeSide += (targetSide - loupeSide) * Math.min(1, (dt || 0.016) * 10);

  var R = 64;
  var lx = W * 0.5 + loupeSide * (W * 0.5 - R - 18);
  var ly = 204;
  var zoom = 2.3;
  var srcR = R / zoom;
  var sx = clamp(fx - srcR, 0, W - srcR * 2);
  var sy = clamp(fy - srcR, 0, H - srcR * 2);

  ctx.save();
  ctx.globalAlpha = loupeAlpha;

  ctx.save();
  ctx.shadowColor = 'rgba(28,14,8,0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#f1c7aa';
  ctx.beginPath(); ctx.arc(lx, ly, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath(); ctx.arc(lx, ly, R, 0, Math.PI * 2); ctx.clip();
  ctx.drawImage(
    cv,
    sx * DPR, sy * DPR, srcR * 2 * DPR, srcR * 2 * DPR,
    lx - R, ly - R, R * 2, R * 2
  );
  var rimG = ctx.createRadialGradient(lx - R * 0.3, ly - R * 0.3, R * 0.1, lx, ly, R);
  rimG.addColorStop(0, 'rgba(255,255,255,0.14)');
  rimG.addColorStop(0.75, 'rgba(255,255,255,0)');
  rimG.addColorStop(1, 'rgba(58,30,18,0.22)');
  ctx.fillStyle = rimG;
  ctx.fillRect(lx - R, ly - R, R * 2, R * 2);
  ctx.restore();

  var ringG = ctx.createLinearGradient(lx - R, ly - R, lx + R, ly + R);
  ringG.addColorStop(0, '#fff4e0');
  ringG.addColorStop(0.5, '#e8c18b');
  ringG.addColorStop(1, '#fff1d6');
  ctx.strokeStyle = ringG;
  ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.arc(lx, ly, R, 0, Math.PI * 2); ctx.stroke();

  ctx.fillStyle = 'rgba(38,22,16,0.72)';
  roundRect(ctx, lx - 34, ly + R - 11, 68, 20, 10); ctx.fill();
  ctx.fillStyle = '#ffeede';
  ctx.font = '600 10.5px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('微距 2.3×', lx, ly + R - 0.5);
  ctx.restore();
}

function drawTouchHandle() {
  if (S.pointer.type !== 'touch' || !S.pointer.down || S.phase !== 'play') return;
  var px = S.pointer.x, py = S.pointer.y;
  var tx = S.tip.x, ty = S.tip.y;
  if (Math.hypot(px - tx, py - ty) < 12) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,248,238,0.42)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(px, py - 12); ctx.lineTo(tx, ty + 10); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,248,238,0.55)';
  ctx.fillStyle = 'rgba(255,248,238,0.14)';
  ctx.beginPath(); ctx.arc(px, py, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

var lastTs = 0;
function loop(ts) {
  if (!lastTs) lastTs = ts;
  var dt = Math.min((ts - lastTs) / 1000, 0.05);
  lastTs = ts;
  S.t += dt;

  // 切换鼠标样式
  if (S.phase === 'play') cv.classList.remove('ui-cursor');
  else cv.classList.add('ui-cursor');

  // 更新男朋友眨眼与情绪计时
  S.bf.blinkT -= dt;
  if (S.bf.blinkT <= 0) {
    S.bf.blinking = !S.bf.blinking;
    S.bf.blinkT = S.bf.blinking ? 0.14 : (2.2 + Math.random() * 2.5);
  }
  if (S.bf.timer > 0) {
    S.bf.timer -= dt;
    if (S.bf.timer <= 0 && S.phase === 'play') {
      S.bf.mood = 'calm';
    }
  }
  if (S.pulseT > 0) S.pulseT = Math.max(0, S.pulseT - dt);
  if (S.shakeAmt > 0) S.shakeAmt = Math.max(0, S.shakeAmt - dt * 14);

  // 更新患处平滑动画
  for (var i = 0; i < S.hairs.length; i++) {
    var h = S.hairs[i];
    if (h.done) h.doneT += dt;
    if (h.dragTrail && h.dragTrail.length) {
      for (var dti = h.dragTrail.length - 1; dti >= 0; dti--) {
        h.dragTrail[dti].life -= dt * (h.held ? 0.65 : 1.8);
        if (h.dragTrail[dti].life <= 0) h.dragTrail.splice(dti, 1);
      }
    }
    if (h.shake > 0) h.shake = Math.max(0, h.shake - dt * 3.5);
    if (h.tug && !h.held) h.tug *= Math.max(0, 1 - dt * 8);
    if (h.red > 0) h.red = Math.max(0, h.red - dt * 0.45);
    var targetHover = (!h.done && S.phase === 'play' && S.hovered === i) ? 1 : 0;
    h.hover += (targetHover - h.hover) * Math.min(1, dt * 12);
  }

  // 更新粒子/飞出物/星光/飘字
  for (var p = S.particles.length - 1; p >= 0; p--) {
    var pt = S.particles[p];
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 260 * dt;
    pt.life -= dt * 1.5;
    if (pt.life <= 0) S.particles.splice(p, 1);
  }
  for (var f = S.flying.length - 1; f >= 0; f--) {
    var fl = S.flying[f];
    fl.x += fl.vx * dt; fl.y += fl.vy * dt; fl.vy += 320 * dt; fl.rot += dt * 5;
    fl.life -= dt * 1.6;
    if (fl.life <= 0) S.flying.splice(f, 1);
  }
  for (var s = S.sparkles.length - 1; s >= 0; s--) {
    S.sparkles[s].life -= dt * S.sparkles[s].speed;
    if (S.sparkles[s].life <= 0) S.sparkles.splice(s, 1);
  }
  for (var fli = S.floats.length - 1; fli >= 0; fli--) {
    var ft = S.floats[fli];
    ft.y += ft.vy * dt;
    ft.life -= dt * 0.9;
    if (ft.life <= 0) S.floats.splice(fli, 1);
  }

  updatePressField(dt);
  if (S.phase === 'wash') updateWash(dt);
  if (S.phase === 'play' && S.endAt && S.t >= S.endAt) startWash();
  if (S.phase === 'result') S.resultT = Math.min(1, S.resultT + dt * 2.4);

  if (S.titleToastT > 0) S.titleToastT = Math.max(0, S.titleToastT - dt);
  if (S.serumFilms && S.serumFilms.length) {
    for (var sfi = S.serumFilms.length - 1; sfi >= 0; sfi--) {
      var sf = S.serumFilms[sfi];
      sf.r = Math.min(sf.maxR, sf.r + dt * 62);
      sf.life -= dt * 1.15;
      if (sf.life <= 0) S.serumFilms.splice(sfi, 1);
    }
  }
  if (S.phase === 'play' || S.phase === 'wash') {
    S.spaDropT -= dt;
    if (S.spaDropT <= 0) {
      S.spaDropT = 7.5 + Math.random() * 5.5;
      Audio.spaDrop();
    }
  }

  // 绘制
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (S.phase === 'title') {
    drawTitle();
    if (S.showCollection) drawCollectionModal();
  } else {
    // 微妙自然呼吸起伏（3.8秒柔和吸呼周期：面部微微膨胀+轻柔起伏，营造活生生躺卧感）
    var breathWave = Math.sin(S.t * 1.65) * 0.65 + Math.sin(S.t * 3.3 - 0.6) * 0.18;
    var breathScale = 1 + breathWave * 0.0042;
    var br = breathWave * 1.15;
    var sx = S.shakeAmt ? (Math.random() - 0.5) * S.shakeAmt : 0;
    var sy = S.shakeAmt ? (Math.random() - 0.5) * S.shakeAmt : 0;

    ctx.save();
    ctx.translate(W * 0.5 + sx, H * 0.5 + br + sy);
    ctx.scale(breathScale, breathScale);
    ctx.translate(-W * 0.5, -H * 0.5);
    ctx.drawImage(S.washDone ? skinCleanCanvas : skinCanvas, 0, -4, W, H + 8);
    drawSkinDeformation();
    drawBlemishes();
    if (S.phase === 'wash') drawWashLayer();
    drawEffects();
    drawActiveTool();
    ctx.restore();

    drawTouchHandle();
    drawMacroLoupe(dt);
    drawHUD();
    drawTray();
    if (S.phase === 'result') drawResult();
  }

  requestAnimationFrame(loop);
}

// 调试/快捷跳关支持（?lv=0..7）
fit();
(function boot() {
  try {
    var q = new URLSearchParams(location.search);
    if (q.has('lv')) {
      var lv = parseInt(q.get('lv'), 10);
      if (isFinite(lv) && lv >= 0 && lv < LEVELS.length) startLevel(lv);
    }
  } catch (e) {}
  window.__skinCare = { startLevel: startLevel, startEndless: startEndlessLevel, startWash: startWash, finishToResult: finishToResult, goTitle: function () { S.phase = 'title'; }, state: S };
})();

requestAnimationFrame(loop);
})();
// 初始化微信广告位
if (typeof AdManager !== 'undefined') AdManager.init(WX_AD_CONFIG);
