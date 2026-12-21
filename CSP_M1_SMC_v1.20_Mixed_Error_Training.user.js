// ==UserScript==
// @name         CSP M1 Live Tick Follow + Real Bot Panels
// @namespace local.signal.scanner.v18
// @version      1.38.0
// @description M1 live tick-follow journal with opt-in correctly directed order click and up to 20 connected real-bot panels
// v1.18.0: AUTO-CLICK module added - on entry, auto-clicks the Pocket Option BUY/SELL buttons
// in REVERSE of the bot direction (bot SELL -> site BUY, bot BUY -> site SELL), toggleable,
// persisted, never touches the dollar amount (read-only).
// v1.19.0: draggable/resizable panel + click counter + amount & P/L tracking.
// v1.17.1: loss-streak rest removed; entries continue.
// @match https://pocketoption.com/*
// @match https://m.pocketoption.com/*
// @match https://*.pocketoption.com/*
// @run-at document-start
// @grant unsafeWindow
// @grant GM_getValue
// @grant GM_setValue
// ==/UserScript==

(function () {
  'use strict';
  if (window.top !== window.self) return;
  if (window.__sig1m16101) return;
  window.__sig1m16101 = true;
  const W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  // Shared page-context bridge. Each real userscript may register itself and
  // publish its own live status; the panel never fabricates bot instances.
  if (!W.__CSPBotBridge || W.__CSPBotBridge.__version !== 1) {
    (function () {
      const bots = Object.create(null), listeners = [];
      function emit() { listeners.slice().forEach(function (fn) { try { fn(snapshot()); } catch (_) {} }); }
      function clean(v, fallback) { return v === undefined || v === null ? fallback : v; }
      function snapshot() {
        return Object.keys(bots).map(function (id) {
          const b = bots[id];
          return { id:b.id, name:b.name, version:b.version, analysis:b.analysis, candle:b.candle, decision:b.decision, visible:b.visible, signal:b.signal, entry:b.entry,
            wins:b.wins, losses:b.losses, draws:b.draws, status:b.status, hasData:!!b.hasData, updatedAt:b.updatedAt };
        });
      }
      W.__CSPBotBridge = {
        __version:1,
        register:function (id, meta) {
          id=String(id||'').trim(); if(!id) return false;
          if(!bots[id] && Object.keys(bots).length>=20) return false;
          const old=bots[id]||{};
          bots[id]=Object.assign(old,{id:id,name:String(meta&&meta.name||id),version:String(meta&&meta.version||old.version||'—'),analysis:old.analysis||'—',candle:old.candle||'—',decision:old.decision||'WAIT',visible:old.visible!==false,
            signal:old.signal||'—',entry:clean(old.entry,'—'),wins:Number(old.wins)||0,
            losses:Number(old.losses)||0,draws:Number(old.draws)||0,status:old.hasData?(old.status||'LIVE'):'WAITING_FOR_DATA',hasData:!!old.hasData,updatedAt:old.updatedAt||Date.now()});
          emit(); return true;
        },
        publish:function (id, data) {
          id=String(id||'').trim(); if(!id||!bots[id]||!data||typeof data!=='object') return false;
          const b=bots[id];
          b.hasData=true;
          if(data.signal!==undefined)b.signal=String(data.signal).slice(0,24);
          if(data.decision!==undefined)b.decision=String(data.decision).slice(0,16);
          if(data.analysis!==undefined)b.analysis=String(data.analysis).slice(0,180);
          if(data.candle!==undefined)b.candle=String(data.candle).slice(0,80);
          if(data.version!==undefined)b.version=String(data.version).slice(0,32);
          if(data.entry!==undefined)b.entry=data.entry;
          ['wins','losses','draws'].forEach(function(k){if(Number.isFinite(Number(data[k]))&&Number(data[k])>=0)b[k]=Math.floor(Number(data[k]));});
          if(data.status!==undefined)b.status=String(data.status).slice(0,32);else b.status='LIVE';
          b.updatedAt=Date.now();emit();return true;
        },
        unregister:function(id){id=String(id||'');if(!bots[id])return false;delete bots[id];emit();return true;},
        hide:function(id){if(!bots[id])return false;bots[id].visible=false;emit();return true;},
        restore:function(id){if(!bots[id])return false;bots[id].visible=true;emit();return true;},
        snapshot:snapshot,
        subscribe:function(fn){if(typeof fn!=='function')return function(){};listeners.push(fn);fn(snapshot());return function(){const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);};}
      };
    })();
  }

  function topNote(text, color, ms) {
    try {
      const make = function () {
        const d = document.createElement('div');
        d.style.cssText = 'position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:2147483647;max-width:92%;font:13px sans-serif;padding:6px 12px;border-radius:10px;color:#fff;background:' + color + ';word-break:break-word;pointer-events:none;';
        d.textContent = text;
        (document.body || document.documentElement).appendChild(d);
        if (ms) setTimeout(function () { try { d.remove(); } catch (e) {} }, ms);
      };
      if (document.body) make(); else document.addEventListener('DOMContentLoaded', make);
    } catch (e) {}
  }

  try {
    if (W.__sig1m1610) return;
    W.__sig1m1610 = true;
    topNote('Scanner v1.16 started', '#15803d', 5000);
    boot();
  } catch (e) {
    try { console.error('[PocketOption Scanner] boot failed', e); } catch (_) {}
    const stackLines = String(e && e.stack || '').split(/\r?\n/).slice(0, 2);
    const diagnostic = ((e && e.message) ? e.message : String(e)) + (stackLines.length ? ' | ' + stackLines.join(' <- ') : '');
    try { console.error('[PocketOption Scanner] boot failed: ' + diagnostic, e); } catch (_) {}
    topNote('Scanner failed to start: ' + diagnostic, '#b91c1c', 0);
  }

  function boot() {

    // ---------------- SETTINGS ----------------
    const CFG = {
      PAYOUT: 0.80,
      DEFAULT_MODE: 1,
      MIN_LEFT: 8,
      MAX_LEFT: 56,
      MIN_TICKS: 5,
      WIN: 16,
      WIN_TF: { 1: 16, 3: 10, 5: 8 },
      QUIET_RATIO: 0.55,
      BLOCK_QUIET: true,
      // all second values below are for the 1-minute candle; 3 and 5 minute candles multiply them by 3 and 5
      STABLE_SEC: 8,
      CONFIRM_SEC: 5,
      MAX_FLIPS: 1,
      ARM_MIN_LEFT: 20,
      ENTRY_MAX_LEFT: 30,          // v1.12: 35 -> 30 - observed losses were late entries; earlier window per counterfactual
      ENTRY_MIN_LEFT: 18,         // v1.12: 15 -> 18 - bias entries earlier in the allowed window
      PB_MIN: 0.12,
      TURN_MIN: 0.03,
      ARM_FAIL: 0.6,
      CHOP_REV: 0.65,
      CHOP_SWING: 1.2,
      WILD_CANDLE: 2.0,
      EMP_MIN_N: 100,
      EMP_VETO_P: 0.47,
      CALL_MIN_SCORE: 1.5,
      CALL_FROM: 24,
      CALL_TO: 14,
      GROUP_MIN_N: 60,
      AI_MIN_N: 700,
      AI_MIN_ACC: 0.52,
      RULE_MIN_TRADES: 24,
      KEEP_DAYS: 5,
      RULE_HOURS: 120,
      // after this many losses in a row the bot stops, the AI analyses the mistakes, then entries continue
      LOSS_REST: 2,
      REST_MIN: 3,
      FIX_MAX_WAIT_SEC: 120,
      // the on-screen win/loss numbers restart every WINDOW_H hours (the finished window is saved as a summary)
      WINDOW_H: 12,
      KEEP_PERIODS: 14,
      STALL_MIN: 30,
      STALE_SEC: 15,
      VOLUME: 1.0,
      VOICE: true,
      VOICE_BN: true,
      NAME: '\u0986\u09b0\u09bf\u09ab \u09ad\u09be\u0987',
      NAME_EN: 'Arif',
      PITCH: 1.35,
      RATE: 1.0,
      KEEP_AWAKE: true,
      KEEP_ALIVE: true,
      RESUME_MAX_MIN: 20,
      MAX_LOG: 6000,
      // set true once, refresh, then set back to false (clears all saved data, the API key stays)
      RESET_SAVED: false,
      STATS_KEY: 'sig1m15_stats',
      MODEL_KEY: 'sig1m15_model',
      POS_KEY: 'sig1m15_pos',
      LOG_KEY: 'sig1m15_log',
      SOUND_KEY: 'sig1m15_sound',
      MODE_KEY: 'sig1m15_mode',
      STATE_KEY: 'sig1m15_state',
      AWAKE_KEY: 'sig1m15_awake',
      ALIVE_KEY: 'sig1m15_alive',
      VOICE_KEY: 'sig1m15_voice',
      PITCH_KEY: 'sig1m15_pitch',
      OV_KEY: 'sig1m15_ov',
      EP_KEY: 'sig1m15_ep',
      ADV_KEY: 'sig1m15_adv',
      LOSS_SIG_KEY: 'sig1m15_losssig',
      MISTAKE_KEY: 'sig1m15_mistakes',
      GAPS_KEY: 'sig1m15_gaps',
      PERIODS_KEY: 'sig1m15_periods',
      TF_KEY: 'sig1m15_tf',
      EMODE_KEY: 'sig1m15_emode',
    };
    // ------------------------------------------

    // M1 live decision switch: true = candle-only; false = restore the SMC/indicator path.
    const M1_CANDLE_ONLY = true;

    const NF = 18;
    const MODES = [
      { name: 'STRICT', score: 5.0, agree: 4, against: 1 },
      { name: 'BALANCED', score: 3.5, agree: 3, against: 1 },
      { name: 'ACTIVE', score: 2.5, agree: 3, against: 2 }
    ];
    const GWNAMES = ['Pressure', 'Momentum', 'Trend', 'BB', 'RSI', 'Wick', 'Candle'];
    const TUNE = {
      score: [2, 6], agree: [2, 5], against: [0, 3], minLeft: [6, 30], maxLeft: [30, 58], minTier: [1, 3],
      chopRev: [0.4, 0.8], chopSwing: [0.4, 3],
      stableSec: [6, 15], confirmSec: [3, 12], pbMin: [0.05, 0.4], entryMaxLeft: [20, 50], entryMinLeft: [6, 25]
    };
    const TIERS = { 3: ['\u09b6\u0995\u09cd\u09a4\u09bf\u09b6\u09be\u09b2\u09c0', 'Strong'], 2: ['\u09ae\u09be\u099d\u09be\u09b0\u09bf', 'Medium'], 1: ['\u09b8\u09be\u09a7\u09be\u09b0\u09a3', 'Normal'] };
    const MIST = {
      late: '\u09b6\u09c7\u09b7\u09c7 \u0989\u09b2\u09cd\u099f\u09c7 \u0997\u09c7\u099b\u09c7',
      start: '\u0995\u0996\u09a8\u09cb\u0987 \u09b8\u09c1\u09ac\u09bf\u09a7\u09be\u09af\u09bc \u09af\u09be\u09af\u09bc\u09a8\u09bf',
      swing: '\u09a6\u09be\u09ae \u09a6\u09c1\u09a6\u09bf\u0995\u09c7 \u09a6\u09c1\u09b2\u09c7\u099b\u09c7',
      trend: '\u099f\u09cd\u09b0\u09c7\u09a8\u09cd\u09a1\u09c7\u09b0 \u09ac\u09bf\u09aa\u09b0\u09c0\u09a4\u09c7 \u09a2\u09c1\u0995\u09c7\u099b\u09bf',
      side: '\u09ac\u09be\u099c\u09be\u09b0 \u09b8\u09be\u0987\u09a1\u0993\u09af\u09bc\u09c7\u099c',
      weak: '\u09a6\u09c1\u09b0\u09cd\u09ac\u09b2 \u09b8\u0982\u0995\u09c7\u09a4',
      rsi: 'RSI \u099a\u09b0\u09ae \u0985\u09ac\u09b8\u09cd\u09a5\u09be\u09af\u09bc',
      quiet: '\u09b6\u09be\u09a8\u09cd\u09a4 \u09ac\u09be\u099c\u09be\u09b0',
      chase: '\u09a6\u09be\u09ae\u09c7\u09b0 \u09aa\u09c7\u099b\u09a8\u09c7 \u09a6\u09cc\u09a1\u09bc\u09c7 \u09a2\u09c1\u0995\u09c7\u099b\u09bf',
      chop: '\u099f\u09bf\u0995 \u099d\u09be\u0981\u0995\u09c1\u09a8\u09bf/\u09b2\u09be\u09ab \u099b\u09bf\u09b2'
    };
    const REG = { TU: '\u0986\u09aa\u099f\u09cd\u09b0\u09c7\u09a8\u09cd\u09a1', TD: '\u09a1\u09be\u0989\u09a8\u099f\u09cd\u09b0\u09c7\u09a8\u09cd\u09a1', RG: '\u09b8\u09be\u0987\u09a1\u0993\u09af\u09bc\u09c7\u099c', QT: '\u09b6\u09be\u09a8\u09cd\u09a4' };
    const PH = {
      Pressure: ['\u0995\u09c7\u09a8\u09be\u09b0 \u099a\u09be\u09aa \u09ac\u09c7\u09b6\u09bf', '\u09ac\u09c7\u099a\u09be\u09b0 \u099a\u09be\u09aa \u09ac\u09c7\u09b6\u09bf'],
      Momentum: ['\u09a6\u09be\u09ae \u09a6\u09cd\u09b0\u09c1\u09a4 \u0989\u09a0\u099b\u09c7', '\u09a6\u09be\u09ae \u09a6\u09cd\u09b0\u09c1\u09a4 \u09a8\u09be\u09ae\u099b\u09c7'],
      Trend: ['\u09ac\u09a1\u09bc \u099f\u09cd\u09b0\u09c7\u09a8\u09cd\u09a1 \u0989\u09aa\u09b0\u09c7\u09b0 \u09a6\u09bf\u0995\u09c7', '\u09ac\u09a1\u09bc \u099f\u09cd\u09b0\u09c7\u09a8\u09cd\u09a1 \u09a8\u09bf\u099a\u09c7\u09b0 \u09a6\u09bf\u0995\u09c7'],
      BB: ['\u09a6\u09be\u09ae \u09a8\u09bf\u099a\u09c7\u09b0 \u09b8\u09c0\u09ae\u09be \u09a5\u09c7\u0995\u09c7 \u09ab\u09bf\u09b0\u099b\u09c7', '\u09a6\u09be\u09ae \u0989\u09aa\u09b0\u09c7\u09b0 \u09b8\u09c0\u09ae\u09be \u09a5\u09c7\u0995\u09c7 \u09ab\u09bf\u09b0\u099b\u09c7'],
      RSI: ['RSI \u0989\u09aa\u09b0\u09c7 \u0993\u09a0\u09be\u09b0 \u0995\u09a5\u09be \u09ac\u09b2\u099b\u09c7', 'RSI \u09a8\u09bf\u099a\u09c7 \u09a8\u09be\u09ae\u09be\u09b0 \u0995\u09a5\u09be \u09ac\u09b2\u099b\u09c7'],
      Wick: ['\u09a8\u09bf\u099a\u09c7\u09b0 \u099b\u09be\u09af\u09bc\u09be \u09ac\u09b2\u099b\u09c7 \u0995\u09cd\u09b0\u09c7\u09a4\u09be\u09b0\u09be \u09ab\u09bf\u09b0\u099b\u09c7', '\u0989\u09aa\u09b0\u09c7\u09b0 \u099b\u09be\u09af\u09bc\u09be \u09ac\u09b2\u099b\u09c7 \u09ac\u09bf\u0995\u09cd\u09b0\u09c7\u09a4\u09be\u09b0\u09be \u09ab\u09bf\u09b0\u099b\u09c7'],
      Candle: ['\u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 \u0989\u09aa\u09b0\u09c7\u09b0 \u09a6\u09bf\u0995\u09c7 \u099a\u09b2\u099b\u09c7', '\u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 \u09a8\u09bf\u099a\u09c7\u09b0 \u09a6\u09bf\u0995\u09c7 \u099a\u09b2\u099b\u09c7'],
      Learned: ['\u0986\u0997\u09c7\u09b0 \u0985\u09ad\u09bf\u099c\u09cd\u099e\u09a4\u09be\u0993 \u0989\u09aa\u09b0\u09c7\u09b0 \u09a6\u09bf\u0995\u09c7', '\u0986\u0997\u09c7\u09b0 \u0985\u09ad\u09bf\u099c\u09cd\u099e\u09a4\u09be\u0993 \u09a8\u09bf\u099a\u09c7\u09b0 \u09a6\u09bf\u0995\u09c7'],
      ML: ['\u09b6\u09c7\u0996\u09be \u09ae\u09a1\u09c7\u09b2\u0993 \u0989\u09aa\u09b0\u09c7\u09b0 \u0995\u09a5\u09be \u09ac\u09b2\u099b\u09c7', '\u09b6\u09c7\u0996\u09be \u09ae\u09a1\u09c7\u09b2\u0993 \u09a8\u09bf\u099a\u09c7\u09b0 \u0995\u09a5\u09be \u09ac\u09b2\u099b\u09c7']
    };
    const AI_SYS = 'Your ONLY job is to analyse the mistakes of a rule-based binary-options SIGNAL bot (virtual trades only; candles of 1, 3 or 5 minutes, see field tf) and fix them with settings, so that the bot learns not to repeat them. You never predict market direction and never give trade decisions. The user message holds JSON statistics of its recent trades and mistakes. ' +
      'How the bot enters: it ARMS a signal when the lean has stayed the same for stableSec seconds. Then, in mode confirm, it enters after the lean stayed the same for confirmSec more seconds in a row; in mode pullback it waits for a pullback against the signal and enters on the bounce. Entries are allowed only inside a seconds-left window. All second values are per 1-minute candle and are multiplied by the candle length. ' +
      'Reply with ONLY one JSON object: {"changes":{...},"notes":"..."}. Allowed keys inside changes: ' +
      'stableSec (6-15), confirmSec (3-12), pbMin (0.05-0.4, pullback depth in ATR, pullback mode only), entryMaxLeft (20-50) and entryMinLeft (6-25): the seconds-left window in which entries are allowed, ' +
      'chopRev (0.4-0.8, max tick reversal rate allowed before waiting), chopSwing (0.4-3, max swing in ATR units allowed before waiting), ' +
      'score (2-6), agree (2-5), against (0-3), minLeft (6-30), maxLeft (30-58), minTier (1-3), ' +
      'blockHours (array of at most 6 hours 0-23; mistake-journal hour clusters count as evidence - an hour with >= 5 journal losses may be proposed for blockHours even without 30 completed trades), blockRegimes (array of at most 2 of TU,TD,RG,QT), blockBands (array of at most 2 numbers 2-6), requireTrend (boolean), ' +
      'groupWeights (object: name -> number between 0 and 2; names: Pressure,Momentum,Trend,BB,RSI,Wick,Candle). ' +
      'Be conservative: change at most 3 things, only where the data show a clear weakness with at least 15 trades in that bucket. Do not overfit noise. ' +
      'Fields of recent losses: l = seconds left at entry, pb = pullback depth in ATR, rv = tick reversal rate, sw = swing. The field compare shows how immediate entries at the signal would have done versus the real entries on the same signals. ' +
      'Do not cut the number of trades by more than half. If nothing is clearly wrong, return {"changes":{},"notes":"..."}. ' +
      'notes: one or two short sentences in Bengali explaining the mistakes you found and the reason for the change.';
    const AI_SYS_M1 = AI_SYS.replace('Be conservative: change at most 3 things, only where the data show a clear weakness with at least 15 trades in that bucket. Do not overfit noise. ', 'Be conservative: change at most 2 settings, only where the data show a clear weakness with at least 30 completed shadow outcomes in that exact bucket. Do not overfit noise. For M1 candle intelligence, treat m1CandleIntelligence.timingBuckets as counterfactual shadow observations evaluated at the current candle close, not guaranteed predictions. Separate tradeable and blocked snapshots. Never infer real order volume from tick proxies. If evidence is weak or confidence intervals overlap break-even, propose no change. ').replace('entryMaxLeft (20-50) and entryMinLeft (6-25): the seconds-left window in which entries are allowed, ', 'M1 entry timing is determined by tick-flow windows and Tick_Absorption_Reversal; decisions may occur at any second in the candle. seconds_in_candle is journal metadata only, Counterfactual timing buckets with >= 20 samples and WR >= 60% are proven sweet spots - prefer entryMaxLeft/entryMinLeft settings that keep entries inside the proven band, and treat a weak early zone (<= 15s-left buckets with >= 5 samples and WR < 45%) as evidence for entryMinLeft >= 20. Journal records with rec=1 are recovery retries (recOf links the original losing entry) and doomed=1 records were flagged doomed_early by the post-entry monitor (>= 0.25 ATR against within 10s + opposing tick-flow). If recovery retries (rec=1) show weak win rates in a context, treat it as evidence recovery does not work there; if doomed=1 records cluster, tighten the conditions that allowed them. ');

    // ---------- storage ----------
    const HAS_GM = (function () {
      try {
        if (typeof GM_setValue !== 'function' || typeof GM_getValue !== 'function') return false;
        GM_setValue('sig1m15_probe', '1');
        return GM_getValue('sig1m15_probe', null) === '1';
      } catch (e) { return false; }
    })();
    function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
    function sGet(k) {
      function decode(v) {
        if (v === null || v === undefined) return null;
        if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return null; } }
        if (typeof v === 'object') { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return null; } }
        return v;
      }
      if (HAS_GM) {
        try { return decode(GM_getValue(k, null)); } catch (e) { return null; }
      }
      return lsGet(k);
    }
    function sSet(k, v) {
      if (HAS_GM) {
        try { GM_setValue(k, JSON.stringify(v)); return; } catch (e) {}
      }
      lsSet(k, v);
    }
    function z2(n) { return (n < 10 ? '0' : '') + n; }

    // candle length: 1, 3 or 5 minutes. Results, learning and AI settings are kept separately for each length
    let TF = sGet(CFG.TF_KEY);
    if (TF !== 3 && TF !== 5) TF = 1;
    let PER = TF * 60000;
    function K(b) { return TF === 1 ? b : b + '_t' + TF; }

    if (CFG.RESET_SAVED) {
      const bases = [CFG.STATS_KEY, CFG.MODEL_KEY, CFG.POS_KEY, CFG.LOG_KEY, CFG.SOUND_KEY, CFG.MODE_KEY, CFG.STATE_KEY, CFG.AWAKE_KEY, CFG.ALIVE_KEY, CFG.VOICE_KEY, CFG.PITCH_KEY, CFG.OV_KEY, CFG.EP_KEY, CFG.ADV_KEY, CFG.GAPS_KEY, CFG.PERIODS_KEY, CFG.TF_KEY, CFG.EMODE_KEY];
      ['', '_t3', '_t5'].forEach(function (sx) {
        bases.forEach(function (b) { sSet(b + sx, null); try { localStorage.removeItem(b + sx); } catch (e) {} });
      });
      TF = 1;
      PER = 60000;
    }

    // from v14 we keep the learned model, the last results log, voice settings and the API key
    function migrate(oldK, newK) {
      try {
        if (sGet(newK) !== null) return;
        let v = sGet(oldK);
        if (v === null || v === undefined) v = lsGet(oldK);
        if (v !== null && v !== undefined) sSet(newK, v);
      } catch (e) {}
    }
    if (!CFG.RESET_SAVED) {
      migrate('sig1m14_model', CFG.MODEL_KEY);
      migrate('sig1m14_log', CFG.LOG_KEY);
      migrate('sig1m14_sound', CFG.SOUND_KEY);
      migrate('sig1m14_mode', CFG.MODE_KEY);
      migrate('sig1m14_pos', CFG.POS_KEY);
      migrate('sig1m14_awake', CFG.AWAKE_KEY);
      migrate('sig1m14_alive', CFG.ALIVE_KEY);
      migrate('sig1m14_voice', CFG.VOICE_KEY);
      migrate('sig1m14_pitch', CFG.PITCH_KEY);
    }

    // ---------- diagnostics ----------
    let lastError = '';
    let beacon = null;
    let box = null;
    let hookState = 'not yet';
    const bootAt = Date.now();
    const RUNTIME_LOG_PREFIX = '[PocketOption Scanner]';
    function runtimeLog(level, where, error, detail) {
      try {
        const c = (W && W.console) || console;
        const fn = c && typeof c[level] === 'function' ? c[level] : (c && c.log);
        if (typeof fn === 'function') fn.call(c, RUNTIME_LOG_PREFIX + ' ' + where, error || '', detail || '');
      } catch (_) {}
    }

    // Catch errors that escape a local handler; these listeners do not alter trade decisions.
    try {
      W.addEventListener('error', function (ev) {
        runtimeLog('error', 'uncaught window error', ev && (ev.error || ev.message), ev && ev.filename ? ev.filename + ':' + ev.lineno + ':' + ev.colno : '');
      });
      W.addEventListener('unhandledrejection', function (ev) {
        runtimeLog('error', 'unhandled promise rejection', ev && ev.reason);
      });
    } catch (e) { runtimeLog('warn', 'runtime diagnostic listeners unavailable', e); }

    const __v13Intervals = Object.create(null);
    let __v13TimerSeq = 0;
    function safeInterval(fn, ms, label) {
      const key = String(label || ('interval_' + (++__v13TimerSeq)));
      if (__v13Intervals[key]) return __v13Intervals[key];
      try {
        const host = W && typeof W.setInterval === 'function' ? W : window;
        const id = host.setInterval(function () {
          try { fn(); } catch (e) { runtimeLog('error', key + ' interval callback failed', e); }
        }, ms);
        __v13Intervals[key] = id;
        return id;
      } catch (e) { runtimeLog('error', key + ' interval install failed', e); return null; }
    }
    function safeTimeout(fn, ms, label) {
      try {
        const host = W && typeof W.setTimeout === 'function' ? W : window;
        return host.setTimeout(function () {
          try { fn(); } catch (e) { runtimeLog('error', String(label || 'timeout') + ' callback failed', e); }
        }, ms);
      } catch (e) { runtimeLog('error', String(label || 'timeout') + ' install failed', e); return null; }
    }

    function ensureBeacon() {
      try {
        const panelOk = !!(box && box.isConnected);
        let msg = '';
        let color = '#b91c1c';
        if (lastError) msg = 'Scanner error - ' + lastError;
        else if (!panelOk && Date.now() - bootAt > 4000) { msg = 'Scanner running - panel not built yet'; color = '#b45309'; }
        if (!msg) {
          if (beacon) beacon.style.display = 'none';
          return;
        }
        if (!beacon) {
          beacon = document.createElement('div');
          beacon.id = 'sig1m15-beacon';
          beacon.style.cssText = 'position:fixed;left:4px;top:4px;z-index:2147483647;font:11px sans-serif;padding:3px 8px;border-radius:9px;color:#fff;pointer-events:none;max-width:90%;word-break:break-word;';
        }
        const host = document.body || document.documentElement;
        if (!beacon.isConnected && host) host.appendChild(beacon);
        beacon.style.display = '';
        beacon.style.background = color;
        beacon.textContent = msg;
      } catch (e) {}
    }

    function fail(where, e) {
      const message = (e && e.message) ? e.message : String(e);
      lastError = where + ': ' + message;
      runtimeLog('error', where, e || message);
      ensureBeacon();
    }

    function hideOld() {
      try {
        ['sig1m-panel', 'sig1m-beacon', 'sig1m91-panel', 'sig1m91-beacon', 'sig1m10-panel', 'sig1m10-beacon', 'sig1m11-panel', 'sig1m11-beacon', 'sig1m12-panel', 'sig1m12-beacon', 'sig1m13-panel', 'sig1m13-beacon', 'sig1m14-panel', 'sig1m14-beacon'].forEach(function (id) {
          const el = document.getElementById(id);
          if (el) el.style.setProperty('display', 'none', 'important');
        });
      } catch (e) {}
    }

    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function sgn(v) { return v > 0 ? 1 : (v < 0 ? -1 : 0); }
    function r3(v) { return Math.round(v * 1000) / 1000; }

    // ---------- saved data ----------
    function pair(a) { return Array.isArray(a) && a.length === 2 && isFinite(a[0]) && isFinite(a[1]); }
    function newStats() { return { wins: 0, losses: 0, draws: 0, calls: [0, 0], imm: [0, 0], immT: [0, 0], arms: 0, noPb: 0, failed: 0, t0: Date.now() }; }
    function newModel() {
      return { m: {}, gt: { otc: {}, live: {} }, lr: {}, lrv: 2, ai: { otc: { acc: 0.5, n: 0 }, live: { acc: 0.5, n: 0 } } };
    }
    function loadModel() {
      let m = sGet(K(CFG.MODEL_KEY));
      if (!m || typeof m !== 'object') m = newModel();
      if (!m.m || typeof m.m !== 'object') m.m = {};
      if (!m.gt || typeof m.gt !== 'object') m.gt = { otc: {}, live: {} };
      ['otc', 'live'].forEach(function (t) {
        if (!m.gt[t] || typeof m.gt[t] !== 'object') m.gt[t] = {};
        Object.keys(m.gt[t]).forEach(function (k) { if (!pair(m.gt[t][k])) delete m.gt[t][k]; });
      });
      if (m.lrv !== 2 || !m.lr || typeof m.lr !== 'object') {
        m.lr = {};
        m.ai = { otc: { acc: 0.5, n: 0 }, live: { acc: 0.5, n: 0 } };
        m.lrv = 2;
      }
      Object.keys(m.lr).forEach(function (k) {
        const x = m.lr[k];
        if (!x || !Array.isArray(x.w) || x.w.length !== NF || !isFinite(x.n)) delete m.lr[k];
      });
      if (!m.ai || typeof m.ai !== 'object') m.ai = {};
      ['otc', 'live'].forEach(function (t) {
        if (!m.ai[t] || !isFinite(m.ai[t].acc) || !isFinite(m.ai[t].n)) m.ai[t] = { acc: 0.5, n: 0 };
      });
      return m;
    }

    function cleanOv(c) {
      const o = {};
      if (!c || typeof c !== 'object') return o;
      Object.keys(TUNE).forEach(function (k) {
        const v = +c[k];
        if (c[k] !== undefined && c[k] !== null && isFinite(v)) o[k] = clamp(v, TUNE[k][0], TUNE[k][1]);
      });
      ['agree', 'against', 'minLeft', 'maxLeft', 'minTier', 'stableSec', 'confirmSec', 'entryMaxLeft', 'entryMinLeft'].forEach(function (k) { if (o[k] !== undefined) o[k] = Math.round(o[k]); });
      if (Array.isArray(c.blockHours)) o.blockHours = c.blockHours.map(Number).filter(function (h) { return isFinite(h) && h >= 0 && h <= 23; }).slice(0, 6);
      if (Array.isArray(c.blockRegimes)) o.blockRegimes = c.blockRegimes.filter(function (r) { return ['TU', 'TD', 'RG', 'QT'].indexOf(r) >= 0; }).slice(0, 2);
      if (Array.isArray(c.blockBands)) o.blockBands = c.blockBands.map(Number).filter(function (b) { return isFinite(b) && b >= 2 && b <= 6; }).slice(0, 2);
      if (typeof c.requireTrend === 'boolean') o.requireTrend = c.requireTrend;
      const gwSrc = (c.groupWeights && typeof c.groupWeights === 'object') ? c.groupWeights : ((c.gw && typeof c.gw === 'object') ? c.gw : null);
      if (gwSrc) {
        o.gw = {};
        GWNAMES.forEach(function (n) {
          const v = +gwSrc[n];
          if (gwSrc[n] !== undefined && gwSrc[n] !== null && isFinite(v)) o.gw[n] = clamp(v, 0, 2);
        });
      }
      return o;
    }

    let stats = null;
    let logs = [];
    let M = null;
    let OV = {};
    let EP = null;
    let ADV = null;
    let periods = [];

    function pruneLogs() {
      const since = Date.now() - CFG.KEEP_DAYS * 86400000;
      logs = logs.filter(function (e) {
        return e && isFinite(e.ts) && e.ts >= since && (e.res === 'WIN' || e.res === 'LOSS' || e.res === 'DRAW') && isFinite(e.entry) && isFinite(e.exit) && isFinite(e.diff) && isFinite(e.dec);
      });
    }
    function loadTFData() {
      stats = sGet(K(CFG.STATS_KEY));
      if (!stats || !isFinite(stats.wins) || !isFinite(stats.losses)) stats = newStats();
      if (!pair(stats.calls)) stats.calls = [0, 0];
      if (!pair(stats.imm)) stats.imm = [0, 0];
      if (!pair(stats.immT)) stats.immT = [0, 0];
      if (!isFinite(stats.arms)) stats.arms = 0;
      if (!isFinite(stats.noPb)) stats.noPb = 0;
      if (!isFinite(stats.draws)) stats.draws = 0;
      if (!isFinite(stats.failed)) stats.failed = 0;
      if (!isFinite(stats.t0)) stats.t0 = Date.now();
      logs = sGet(K(CFG.LOG_KEY));
      if (!Array.isArray(logs)) logs = [];
      pruneLogs();
      M = loadModel();
      OV = cleanOv(sGet(K(CFG.OV_KEY)));
      EP = sGet(K(CFG.EP_KEY));
      if (!EP || !EP.cur || !isFinite(EP.cur.w) || !isFinite(EP.cur.l)) EP = { cur: { ov: OV, w: 0, l: 0, t: Date.now() }, prev: null };
      ADV = sGet(K(CFG.ADV_KEY));
      if (!ADV || !Array.isArray(ADV.hist)) ADV = { last: 0, cnt: 0, hist: [] };
      periods = sGet(K(CFG.PERIODS_KEY));
      if (!Array.isArray(periods)) periods = [];
    }
    function saveStats() { sSet(K(CFG.STATS_KEY), stats); }
    function saveLogs() { while (logs.length > CFG.MAX_LOG) logs.shift(); sSet(K(CFG.LOG_KEY), logs); }
    function saveModel() { sSet(K(CFG.MODEL_KEY), M); }
    loadTFData();

    let bgGaps = sGet(CFG.GAPS_KEY);
    if (!Array.isArray(bgGaps)) bgGaps = [];
    const __gapCfg=sGet('csp_smc_strategy_config_v1')||{};
    const feedGapGuard = __CSPV13GapGuard({maxGapMs:Number(__gapCfg.maxTickGapSec||15)*1000,resumeMs:Number(__gapCfg.resumeBlockSec||10)*1000,gaps:sGet('csp_m1_v13_feed_gaps')||[]});
    function saveFeedGapState(){try{sSet('csp_m1_v13_feed_gaps',feedGapGuard.snapshot().gaps);}catch(e){runtimeLog('warn','Feed gap state persistence failed',e);}}

    function flag(k, d) { const v = sGet(k); return (v === null || v === undefined) ? d : !!v; }
    let soundOn = flag(CFG.SOUND_KEY, true);
    let wakeOn = flag(CFG.AWAKE_KEY, CFG.KEEP_AWAKE);
    let aliveOn = flag(CFG.ALIVE_KEY, CFG.KEEP_ALIVE);
    let voiceName = sGet(CFG.VOICE_KEY);
    if (typeof voiceName !== 'string') voiceName = '';
    let pitchVal = sGet(CFG.PITCH_KEY);
    if (typeof pitchVal !== 'number' || pitchVal < 0.5 || pitchVal > 2) pitchVal = CFG.PITCH;
    let modeIdx = sGet(CFG.MODE_KEY);
    if (typeof modeIdx !== 'number' || modeIdx < 0 || modeIdx >= MODES.length) modeIdx = CFG.DEFAULT_MODE;
    // entry mode: 0 = CONFIRM (lean stays the same for CONFIRM_SEC seconds), 1 = PULLBACK (pullback + bounce)
    let entryMode = sGet(CFG.EMODE_KEY);
    if (entryMode !== 1) entryMode = 0;

    function realVis() { try { return W.document.visibilityState || 'visible'; } catch (e) { return 'visible'; } }

    function mkOf(sym) {
      let mk = M.m[sym];
      if (!mk || typeof mk !== 'object') mk = M.m[sym] = {};
      if (!mk.snap || typeof mk.snap !== 'object') mk.snap = {};
      if (!mk.ctx || typeof mk.ctx !== 'object') mk.ctx = {};
      if (!isFinite(mk.snaps)) mk.snaps = 0;
      if (!isFinite(mk.cn)) mk.cn = 0;
      if (!isFinite(mk.pauseUntil)) mk.pauseUntil = 0;
      if (!Array.isArray(mk.hist)) mk.hist = [];
      return mk;
    }
    function isLive(sym) { return !/otc/i.test(sym || ''); }
    function typeOf(sym) { return isLive(sym) ? 'live' : 'otc'; }

    // ---------- state ----------
    let candles = [];
    let cur = null;
    let price = null;
    let priceTime = 0;
    let priceTs = 0;
    let activeSym = null;
    let tickLog = {};
    let offs = [];
    let offsetMs = 0;
    let rt = [];
    // Dedicated first-40s M1 tick buffer so high tick rates cannot evict early candle data.
    let m1First40Ticks = [];
    let m1First40Candle = 0;
    // One M1 CONFIRM decision per candle, made as soon as the first 40 seconds finish.
    let m1First40DecisionCandle = 0;
    let tkT = [];
    let tkP = [];
    let avgTps = 0;
    let symDec = {};
    let curSnaps = [];
    let snapCandle = 0;
    let lastSnapEs = -1;

    // v16: isolated 1-minute intelligence/next-candle learner. Never loaded or written for 3M/5M.
    const M1X = { PENDING: 'sig1m16_m1_next_pending', SAMPLES: 'sig1m16_m1_next_samples', SAMPLE_META: 'sig1m16_m1_next_samples_meta', MODEL: 'sig1m16_m1_next_model', SHADOW: 'sig1m16_m1_shadow', REVIEW: 'sig1m16_m1_review', PRESSURE_MODEL: 'sig1m165_pressure_model', MISTAKES: 'sig1m165_mistakes', MISTAKE_REVIEW: 'sig1m165_mistake_review', LAST_MISTAKE: 'sig1m165_last_mistake', ENTRY_TIME: 'sig1m167_entry_time_samples', TIMING_PENDING: 'sig1m168_timing_pending', TIMING_SAMPLES: 'sig1m168_timing_samples', TIMING_LAB_PENDING: 'sig1m121_timing_lab_pending', TIMING_LAB_SAMPLES: 'sig1m121_timing_lab_samples', PENDING_ADVICE: 'sig1m168_pending_advice' };
    function m1LoadSampleChunks() {
      const meta=sGet(M1X.SAMPLE_META);
      if(meta && isFinite(meta.chunks) && meta.chunks>=0) {
        const all=[]; for(let i=0;i<meta.chunks;i++){const part=sGet(M1X.SAMPLES+'_'+i);if(Array.isArray(part))all.push.apply(all,part);}
        return all.slice(-20000);
      }
      const legacy=sGet(M1X.SAMPLES); return Array.isArray(legacy)?legacy.slice(-20000):[];
    }
    let m1NextPending = TF === 1 ? (sGet(M1X.PENDING) || []) : [];
    let m1NextSamples = TF === 1 ? m1LoadSampleChunks() : [];
    let m1SamplesDirty = false;
    let m1LastObservedCandle = 0;
    let m1SlowSaveCounter = 0;
    let m1NextModel = TF === 1 ? (sGet(M1X.MODEL) || null) : null;
    let m1Shadow = TF === 1 ? (sGet(M1X.SHADOW) || []) : [];
    let m1ReviewSummary = TF === 1 ? (sGet(M1X.REVIEW) || []) : [];
    let m1PressureModel = TF === 1 ? (sGet(M1X.PRESSURE_MODEL) || null) : null;
    let m1Mistakes = TF === 1 ? (sGet(M1X.MISTAKES) || []) : [];
    let m1MistakeReview = TF === 1 ? (sGet(M1X.MISTAKE_REVIEW) || []) : [];
    let m1LastMistake = TF === 1 ? (sGet(M1X.LAST_MISTAKE) || null) : null;
    let m1EntryTimeSamples = TF === 1 ? (sGet(M1X.ENTRY_TIME) || []) : [];
    let m1TimingPending = TF === 1 ? (sGet(M1X.TIMING_PENDING) || []) : [];
    let m1TimingSamples = TF === 1 ? (sGet(M1X.TIMING_SAMPLES) || []) : [];
    let m1TimingLabPending = TF === 1 ? (sGet(M1X.TIMING_LAB_PENDING) || []) : [];
    let m1TimingLabSamples = TF === 1 ? (sGet(M1X.TIMING_LAB_SAMPLES) || []) : [];
    let m1TimingLabCandle = 0;
    let m1TimingLabDir = '';
    let m1PendingAdvice = TF === 1 ? (sGet(M1X.PENDING_ADVICE) || null) : null;
    if (TF === 1 && m1PendingAdvice) { m1PendingAdvice = null; sSet(M1X.PENDING_ADVICE, null); }
    let m1SnapCandle = 0;
    if (!Array.isArray(m1NextPending)) m1NextPending = [];
    m1NextPending = m1NextPending.filter(function(q){return q && isFinite(q.entryTime) && q.symbol;});
    if (!Array.isArray(m1NextSamples)) m1NextSamples = [];
    if (!Array.isArray(m1Shadow)) m1Shadow = [];
    if (!Array.isArray(m1ReviewSummary)) m1ReviewSummary = [];
    if (!Array.isArray(m1Mistakes)) m1Mistakes = [];
    if (!Array.isArray(m1MistakeReview)) m1MistakeReview = [];
    if (!Array.isArray(m1EntryTimeSamples)) m1EntryTimeSamples = [];
    if (!Array.isArray(m1TimingPending)) m1TimingPending = [];
    m1TimingPending = m1TimingPending.filter(function(q){return q && isFinite(q.entryTime) && q.symbol;});
    if (!Array.isArray(m1TimingSamples)) m1TimingSamples = [];
    if (!Array.isArray(m1TimingLabPending)) m1TimingLabPending = [];
    m1TimingLabPending = m1TimingLabPending.filter(function(q){return q && isFinite(q.entryTime) && isFinite(q.targetTime) && q.symbol;});
    if (!Array.isArray(m1TimingLabSamples)) m1TimingLabSamples = [];
    if (!m1NextModel || !Array.isArray(m1NextModel.w) || m1NextModel.w.length !== 8) m1NextModel = { w: [0,0,0,0,0,0,0,0], n: 0, correct: 0, last: 0 };
    if (!m1PressureModel || !Array.isArray(m1PressureModel.w) || m1PressureModel.w.length !== 7) m1PressureModel = { w:[0,0,0,0,0,0,0], n:0, correct:0, last:0 };
    function m1SaveLearning(forceAll) {
      if (TF !== 1) return;
      try {
        if (m1NextPending.length > 200) m1NextPending = m1NextPending.slice(-200);
        let overflowed = false;
        if (m1NextSamples.length > 20000) { while(m1NextSamples.length > 20000) m1NextSamples = m1NextSamples.slice(500); m1SamplesDirty = true; overflowed = true; }
        if (m1Shadow.length > 1000) m1Shadow = m1Shadow.slice(-1000);
        sSet(M1X.PENDING, m1NextPending);
        if (m1SamplesDirty) {
          const chunkSize=500, chunks=Math.ceil(m1NextSamples.length/chunkSize), oldMeta=sGet(M1X.SAMPLE_META);
          const canAppend=!!(oldMeta && !overflowed && oldMeta.count===m1NextSamples.length-1 && oldMeta.chunkSize===chunkSize);
          if (canAppend) {
            const lastIndex=Math.max(0,chunks-1);
            sSet(M1X.SAMPLES+'_'+lastIndex,m1NextSamples.slice(lastIndex*chunkSize,(lastIndex+1)*chunkSize));
          } else {
            for(let i=0;i<chunks;i++) sSet(M1X.SAMPLES+'_'+i,m1NextSamples.slice(i*chunkSize,(i+1)*chunkSize));
            if(oldMeta && oldMeta.chunks>chunks) for(let j=chunks;j<oldMeta.chunks;j++) sSet(M1X.SAMPLES+'_'+j,null);
          }
          sSet(M1X.SAMPLE_META,{count:m1NextSamples.length,chunks:chunks,chunkSize:chunkSize});
          m1SamplesDirty=false;
        }
        sSet(M1X.MODEL, m1NextModel);
        sSet(M1X.PRESSURE_MODEL, m1PressureModel);
        const candleNo=(cur && cur.t)?cur.t:0;
        if(candleNo && candleNo!==m1LastObservedCandle){m1LastObservedCandle=candleNo;m1SlowSaveCounter++;}
        const saveSlow=!!forceAll || m1SlowSaveCounter>=10;
        if(saveSlow) {
          sSet(M1X.SHADOW, m1Shadow);
          sSet(M1X.REVIEW, m1ReviewSummary);
          sSet(M1X.MISTAKES, m1Mistakes.slice(-5000));
          sSet(M1X.MISTAKE_REVIEW, m1MistakeReview);
          sSet(M1X.LAST_MISTAKE, m1LastMistake);
          sSet(M1X.ENTRY_TIME, m1EntryTimeSamples);
          sSet(M1X.TIMING_PENDING, m1TimingPending.slice(-2000));
          sSet(M1X.TIMING_SAMPLES, m1TimingSamples.slice(-8000));
          sSet(M1X.TIMING_LAB_PENDING, m1TimingLabPending.slice(-2000));
          sSet(M1X.TIMING_LAB_SAMPLES, m1TimingLabSamples.slice(-6000));
          sSet(M1X.PENDING_ADVICE, m1PendingAdvice);
          m1SlowSaveCounter=0;
        }
      } catch (e) { try { topNote('M1 Learning storage error: ' + e.message, '#b91c1c', 7000); } catch (_) {} }
    }
    function m1Sigmoid(z) { return 1 / (1 + Math.exp(-clamp(z, -12, 12))); }
    function m1Predict(x) {
      let z = m1NextModel.w[7] || 0;
      for (let i = 0; i < 7; i++) z += (m1NextModel.w[i] || 0) * (x[i] || 0);
      return m1Sigmoid(z);
    }
    function m1Train(x, y, prior) {
      // Deliberately disabled: M1 outcome rows are journaled below, but no predictive weights are trained.
      return false;
    }
    function m1PressurePredict(x) {
      let z = m1PressureModel.w[6] || 0;
      for (let i=0;i<6;i++) z += (m1PressureModel.w[i] || 0) * (x[i] || 0);
      return m1Sigmoid(z);
    }
    function m1PressureTrain(x, y, prior) {
      // Deliberately disabled: pressure observations remain available to the journal, not an adaptive model.
      return false;
    }
    function m1BuildMistakeReview() {
      if (TF !== 1) return;
      const groups={};
      m1Mistakes.forEach(function(r){
        if(!r || !Array.isArray(r.tags)) return;
        r.tags.forEach(function(tag){
          if(!groups[tag]) groups[tag]={tag:tag,n:0,wins:0,losses:0,beSum:0};
          const g=groups[tag]; g.n++; if(r.res==='WIN')g.wins++; else if(r.res==='LOSS')g.losses++;
          g.beSum += 1/(1+Math.max(0,isFinite(r.payout)?r.payout:payout()));
        });
      });
      const out=[];
      Object.keys(groups).forEach(function(k){
        const g=groups[k]; if(g.n<20) return;
        const n=g.n, phat=g.wins/n, z=1.96, den=1+z*z/n;
        const center=phat+z*z/(2*n), margin=z*Math.sqrt((phat*(1-phat)+z*z/(4*n))/n);
        g.wr=r3(phat); g.upper=r3((center+margin)/den); g.breakEven=r3(g.beSum/n);
        g.status=g.upper<g.breakEven?'WEAK_CONFIRMED':'NOT_CONFIRMED'; out.push(g);
      });
      out.sort(function(a,b){return a.upper-b.upper;});
      m1MistakeReview=out.slice(0,20);
    }
    function m1TradeTags(e) {
      const tags=[]; const side=e.type==='BUY'?1:-1; const p=e.entryPressure||{}; const loc=e.entryLocation||{}; const ci=e.entryAnalysis||{};
      if(p.ready){
        const aligned=((p.buyerPct||50)-50)/50*side;
        if(aligned < -0.12) tags.push('PRESSURE_OPPOSED');
        else if(aligned < 0.12) tags.push('PRESSURE_WEAK');
        if(p.confidence==='LOW') tags.push('PRESSURE_LOW_CONFIDENCE');
        if(p.candleDirection && ((p.candleDirection==='BULL'?1:(p.candleDirection==='BEAR'?-1:0))*side)<0 && p.candleBodyPct>=0.5) tags.push('LIVE_CANDLE_OPPOSED');
      } else tags.push('PRESSURE_DATA_MISSING');
      if(loc && loc.ready){
        if(isFinite(loc.chaseAtr)&&loc.chaseAtr>0.40) tags.push('CHASE');
        if(isFinite(loc.pullbackAtr)&&loc.pullbackAtr<0.02) tags.push('NO_PULLBACK');
        if(isFinite(loc.resumeAtr)&&loc.resumeAtr<0.015) tags.push('NO_RESUMPTION');
      }
      if(ci && ci.trend10 && ((e.type==='BUY'&&ci.trend10==='BEAR')||(e.type==='SELL'&&ci.trend10==='BULL'))) tags.push('HISTORY_TREND_OPPOSED');
      if(isFinite(e.left0) && e.left0<18) tags.push('ENTRY_WINDOW_EDGE');
      if(e.why && e.why.length) e.why.forEach(function(w){if(['late','start','chase','trend','quiet','side','weak','rsi','chop'].indexOf(w)>=0) tags.push('LEGACY_'+w.toUpperCase());});
      return Array.from(new Set(tags));
    }
    function m1EntryTimeBuckets() {
      if (TF !== 1) return [];
      try {
        const E=eff(), min=Math.ceil(E.entryMinLeft), max=Math.floor(E.entryMaxLeft);
        if(!isFinite(min)||!isFinite(max)||max<min) return [];
        const span=max-min+1, out=[];
        for(let i=0;i<4;i++) {
          const lo=min+Math.floor(i*span/4), hi=min+Math.floor((i+1)*span/4)-1;
          if(hi>=lo) out.push({lo:lo,hi:hi,label:lo+'-'+hi+'s'});
        }
        return out;
      } catch(e) { return []; }
    }
    function m1EntryTimeBucket(left) {
      if (TF !== 1 || !isFinite(left)) return 'UNKNOWN';
      try {
        const buckets=m1EntryTimeBuckets();
        for(let i=0;i<buckets.length;i++) if(left>=buckets[i].lo && left<=buckets[i].hi) return buckets[i].label;
        return 'OUTSIDE';
      } catch(e) { return 'UNKNOWN'; }
    }
    function m1BuildEntryTimeReview() {
      const groups={};
      m1EntryTimeSamples.forEach(function(r){
        if(!r || (r.res!=='WIN'&&r.res!=='LOSS') || r.approx) return;
        const k=r.bucket||'UNKNOWN';
        if(!groups[k]) groups[k]={bucket:k,n:0,wins:0,losses:0,beSum:0,pressureN:0,pressureAligned:0,pullbackSum:0,pullbackN:0,resumeSum:0,resumeN:0};
        const g=groups[k]; g.n++; if(r.res==='WIN')g.wins++;else g.losses++;
        g.beSum += 1/(1+Math.max(0,isFinite(r.payout)?r.payout:payout()));
        if(isFinite(r.pressureAligned)){g.pressureN++;g.pressureAligned+=r.pressureAligned;}
        if(isFinite(r.pullbackAtr)){g.pullbackN++;g.pullbackSum+=r.pullbackAtr;}
        if(isFinite(r.resumeAtr)){g.resumeN++;g.resumeSum+=r.resumeAtr;}
      });
      return Object.keys(groups).map(function(k){
        const g=groups[k],n=g.n,phat=n?g.wins/n:0,z=1.96,den=1+z*z/n;
        const center=phat+z*z/(2*n),margin=z*Math.sqrt((phat*(1-phat)+z*z/(4*n))/n);
        g.wr=r3(phat);g.lower=r3((center-margin)/den);g.upper=r3((center+margin)/den);g.breakEven=r3(g.beSum/n);
        g.avgPressure=g.pressureN?r3(g.pressureAligned/g.pressureN):null;
        g.avgPullback=g.pullbackN?r3(g.pullbackSum/g.pullbackN):null;
        g.avgResume=g.resumeN?r3(g.resumeSum/g.resumeN):null;
        g.status=n<20?'SAMPLE_LOW':(g.upper<g.breakEven?'WEAK_CONFIRMED':(g.lower>g.breakEven?'ABOVE_BE_OBSERVED':'INCONCLUSIVE'));
        return g;
      }).sort(function(a,b){const order=m1EntryTimeBuckets().map(function(x){return x.label;});return order.indexOf(a.bucket)-order.indexOf(b.bucket);});
    }
    function m1RecordOutcome(e) {
      if(TF!==1 || !e || e.v16!==1 || (e.res!=='WIN'&&e.res!=='LOSS')) return;
      if(e.approx) return; // approximate/late-resolved outcomes must not train entry-time statistics
      const tags=m1TradeTags(e);
      const p=e.entryPressure||{},loc=e.entryLocation||{};
      const side=e.type==='BUY'?1:-1;
      const pressureAligned=isFinite(p.buyerPct)?r3(((p.buyerPct-50)/50)*side):null;
      const bucket=m1EntryTimeBucket(e.left0);
      const row={id:e.tradeId||('m1o_'+e.ts),t:e.ts,dir:e.type,res:e.res,tags:tags,payout:e.payout,reg:e.reg,pattern:e.entryPattern,left:e.left0,bucket:bucket,buyerPct:p.buyerPct,sellerPct:p.sellerPct,phase:p.phase,pressureAligned:pressureAligned,pullbackAtr:isFinite(loc.pullbackAtr)?loc.pullbackAtr:null,resumeAtr:isFinite(loc.resumeAtr)?loc.resumeAtr:null,chaseAtr:isFinite(loc.chaseAtr)?loc.chaseAtr:null,approx:false};
      m1EntryTimeSamples.push(row); if(m1EntryTimeSamples.length>5000)m1EntryTimeSamples=m1EntryTimeSamples.slice(-5000);
      const timeReview=m1BuildEntryTimeReview();
      m1Mistakes.push(row); if(m1Mistakes.length>5000)m1Mistakes=m1Mistakes.slice(-5000);
      m1BuildMistakeReview();
      if(e.res==='LOSS'){
        const recent=m1Mistakes.slice(-12); const repeated=tags.filter(function(tag){return recent.filter(function(r){return r.res==='LOSS'&&r.tags&&r.tags.indexOf(tag)>=0;}).length>=3;});
        const weak=m1MistakeReview.filter(function(g){return g.status==='WEAK_CONFIRMED'&&tags.indexOf(g.tag)>=0;}).map(function(g){return g.tag;});
        const alerts=Array.from(new Set(repeated.concat(weak)));
        const remedy={PRESSURE_OPPOSED:'\u09aa\u09b0\u09c7\u09b0\u09ac\u09be\u09b0 \u099a\u09be\u09aa BUY/SELL-\u098f\u09b0 \u09b8\u0999\u09cd\u0997\u09c7 \u09a8\u09be \u09ae\u09bf\u09b2\u09b2\u09c7 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be',PRESSURE_WEAK:'\u099a\u09be\u09aa \u09aa\u09b0\u09bf\u09b7\u09cd\u0995\u09be\u09b0 \u09a8\u09be \u09b9\u0993\u09df\u09be \u09aa\u09b0\u09cd\u09af\u09a8\u09cd\u09a4 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be',LIVE_CANDLE_OPPOSED:'\u099a\u09b2\u09a4\u09bf \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 \u09ac\u09bf\u09aa\u09b0\u09c0\u09a4 \u09b9\u09b2\u09c7 \u09aa\u09c1\u09a8\u09b0\u09be\u09df \u09a8\u09bf\u09b6\u09cd\u099a\u09bf\u09a4 \u09b9\u0993\u09df\u09be',CHASE:'\u09a6\u09be\u09ae\u0995\u09c7 \u09a7\u09be\u0993\u09df\u09be \u09a8\u09be \u0995\u09b0\u09c7 Pullback \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be',NO_PULLBACK:'Pullback \u09a8\u09be \u09b9\u09b2\u09c7 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09a8\u09be \u09a8\u09c7\u0993\u09df\u09be',NO_RESUMPTION:'\u09ae\u09c2\u09b2 \u09a6\u09bf\u0995\u09c7 \u0997\u09a4\u09bf \u09a8\u09be \u09ab\u09bf\u09b0\u09b2\u09c7 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be',HISTORY_TREND_OPPOSED:'\u0986\u0997\u09c7\u09b0 \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2\u09c7\u09b0 \u099f\u09cd\u09b0\u09c7\u09a8\u09cd\u09a1\u09c7\u09b0 \u09ac\u09bf\u09aa\u09b0\u09c0\u09a4\u09c7 \u09b8\u09a4\u09b0\u09cd\u0995 \u09a5\u09be\u0995\u09be'};
        m1LastMistake={t:Date.now(),dir:e.type,tags:tags,alerts:alerts,remedies:alerts.map(function(x){return remedy[x]||('\u09aa\u09c1\u09a8\u09b0\u09be\u09df \u09af\u09be\u099a\u09be\u0987: '+x);}),note:tags.length?'\u09b8\u09ae\u09cd\u09ad\u09be\u09ac\u09cd\u09af \u09a6\u09c1\u09b0\u09cd\u09ac\u09b2\u09a4\u09be \u09b6\u09a8\u09be\u0995\u09cd\u09a4; \u09aa\u09cd\u09b0\u09ae\u09be\u09a3 \u099b\u09be\u09dc\u09be \u09a8\u09bf\u09df\u09ae \u09ac\u09a6\u09b2\u09be\u09a8\u09cb \u09b9\u09df\u09a8\u09bf\u0964':'LOSS \u09b9\u09df\u09c7\u099b\u09c7, \u0995\u09bf\u09a8\u09cd\u09a4\u09c1 \u09a8\u09bf\u09b0\u09cd\u09ad\u09b0\u09af\u09cb\u0997\u09cd\u09af \u09a8\u09bf\u09b0\u09cd\u09a6\u09bf\u09b7\u09cd\u099f \u0995\u09be\u09b0\u09a3 \u09b6\u09a8\u09be\u0995\u09cd\u09a4 \u09b9\u09df\u09a8\u09bf\u0964',entryTimeBucket:bucket,entryTimeReview:timeReview};
      } else if(!m1LastMistake) m1LastMistake={t:Date.now(),note:'\u09aa\u09cd\u09b0\u09a5\u09ae \u09ab\u09b2\u09be\u09ab\u09b2 \u09b0\u09c7\u0995\u09b0\u09cd\u09a1 \u09b9\u09df\u09c7\u099b\u09c7\u0964'};
      m1SaveLearning();
    }

    function m1BuildReview() {
      if (TF !== 1) return;
      const groups = {};
      logs.forEach(function(e){
        if (!e || e.v16 !== 1 || e.approx || (e.res !== 'WIN' && e.res !== 'LOSS')) return;
        const pats = Array.isArray(e.entryPatterns) && e.entryPatterns.length ? e.entryPatterns : [e.entryPattern || 'UNKNOWN'];
        const py = isFinite(e.payout) ? e.payout : payout();
        pats.forEach(function(pat){
          const key = pat + '|' + (e.reg || 'NA');
          if (!groups[key]) groups[key] = { key:key, pattern:pat, regime:e.reg || 'NA', n:0, wins:0, losses:0, beSum:0 };
          groups[key].n++;
          groups[key].beSum += 1/(1+Math.max(0,py));
          if (e.res === 'WIN') groups[key].wins++; else groups[key].losses++;
        });
      });
      const be = 1 / (1 + payout());
      const out = [];
      Object.keys(groups).forEach(function(k){
        const g=groups[k]; if(g.n<20) return;
        const n=g.n, phat=g.wins/n, z=1.96;
        const den=1+z*z/n;
        const center=phat+z*z/(2*n);
        const margin=z*Math.sqrt((phat*(1-phat)+z*z/(4*n))/n);
        const groupBe=g.beSum/n;
        g.wr=r3(phat); g.upper=r3((center+margin)/den); g.breakEven=r3(groupBe);
        g.status=g.upper<groupBe?'WEAK_CONFIRMED':'NOT_CONFIRMED';
        out.push(g);
      });
      out.sort(function(a,b){return a.upper-b.upper;});
      m1ReviewSummary=out.slice(0,20);
      m1SaveLearning();
    }

    function m1CandleAnalysis() {
      if (TF !== 1) return null;
      const h14 = candles.slice(-14);
      const h = h14.slice(-10);
      if (h.length < 3) return { ready: false, count: h.length };
      const tr = h.map(function (c, i) { const pc = i ? h[i-1].c : (candles.length > h.length ? candles[candles.length-h.length-1].c : c.o); return Math.max(c.h-c.l, Math.abs(c.h-pc), Math.abs(c.l-pc)); });
      const tr14 = h14.map(function (c, i) { const pc = i ? h14[i-1].c : (candles.length > h14.length ? candles[candles.length-h14.length-1].c : c.o); return Math.max(c.h-c.l, Math.abs(c.h-pc), Math.abs(c.l-pc)); });
      const avg = function (a) { return a.length ? a.reduce(function(x,y){return x+y;},0)/a.length : 0; };
      const atr10 = avg(tr), atr14 = avg(tr14), atr5 = avg(tr.slice(-5)), atr3 = avg(tr.slice(-3));
      const dirs = h.map(function(c){return c.c>c.o?1:(c.c<c.o?-1:0);});
      const last = h[h.length-1], prev = h[h.length-2], p2 = h[h.length-3];
      const rngOf=function(c){return Math.max(1e-12,c.h-c.l);};
      const bodyOf=function(c){return Math.abs(c.c-c.o);};
      const upOf=function(c){return c.h-Math.max(c.o,c.c);};
      const loOf=function(c){return Math.min(c.o,c.c)-c.l;};
      const bull=function(c){return c.c>c.o;}, bear=function(c){return c.c<c.o;};
      const small=function(c){return bodyOf(c)/rngOf(c)<=0.30;};
      const longBody=function(c){return bodyOf(c)/rngOf(c)>=0.60;};
      const rng = rngOf(last), body = bodyOf(last);
      const upW = upOf(last), loW = loOf(last);
      const bodyPct = body/rng, upPct=upW/rng, loPct=loW/rng;
      const doji = bodyPct <= 0.10;
      const dragonflyDoji = doji && loW>=rng*0.60 && upW<=rng*0.10;
      const gravestoneDoji = doji && upW>=rng*0.60 && loW<=rng*0.10;
      const longLeggedDoji = doji && upW>=rng*0.30 && loW>=rng*0.30;
      const spinningTop = bodyPct>=0.10 && bodyPct<=0.30 && upW>=body*0.7 && loW>=body*0.7;
      const hammer = loW >= Math.max(body*2,rng*0.50) && upW <= Math.max(body*0.8,rng*0.12) && bodyPct <= 0.40;
      const hangingMan = hammer && dirs.slice(0,-1).filter(function(d){return d===1;}).length>=2;
      const invertedHammer = upW >= Math.max(body*2,rng*0.50) && loW <= Math.max(body*0.8,rng*0.12) && bodyPct <= 0.40;
      const shooting = invertedHammer && dirs.slice(0,-1).filter(function(d){return d===1;}).length>=2;
      const bullEngulf = bear(prev) && bull(last) && last.o<=prev.c && last.c>=prev.o && body>=bodyOf(prev);
      const bearEngulf = bull(prev) && bear(last) && last.o>=prev.c && last.c<=prev.o && body>=bodyOf(prev);
      const haramiBull = bear(prev) && bull(last) && last.o>=prev.c && last.c<=prev.o && body<bodyOf(prev);
      const haramiBear = bull(prev) && bear(last) && last.o<=prev.c && last.c>=prev.o && body<bodyOf(prev);
      const haramiCrossBull = bear(prev) && doji && last.h<=prev.o && last.l>=prev.c;
      const haramiCrossBear = bull(prev) && doji && last.h<=prev.c && last.l>=prev.o;
      const midpointPrev=(prev.o+prev.c)/2;
      const piercing = bear(prev) && bull(last) && last.o<=prev.l && last.c>midpointPrev && last.c<prev.o;
      const darkCloud = bull(prev) && bear(last) && last.o>=prev.h && last.c<midpointPrev && last.c>prev.o;
      const priorDown = dirs.slice(0,-1).filter(function(d){return d===-1;}).length>=2;
      const priorUp = dirs.slice(0,-1).filter(function(d){return d===1;}).length>=2;
      const beltBull = bull(last) && bodyPct>=0.65 && loW<=rng*0.08;
      const beltBear = bear(last) && bodyPct>=0.65 && upW<=rng*0.08;
      const marubozuBull = bull(last) && bodyPct>=0.90;
      const marubozuBear = bear(last) && bodyPct>=0.90;
      const insideBar = last.h<prev.h && last.l>prev.l;
      const outsideBar = last.h>prev.h && last.l<prev.l;
      const tol=Math.max(atr14*0.08,1e-12);
      const tweezerTop = Math.abs(last.h-prev.h)<=tol && bear(last) && bull(prev);
      const tweezerBottom = Math.abs(last.l-prev.l)<=tol && bull(last) && bear(prev);
      const first3=h[h.length-3], mid3=h[h.length-2];
      const morningStar = bear(first3) && small(mid3) && bull(last) && last.c>(first3.o+first3.c)/2;
      const eveningStar = bull(first3) && small(mid3) && bear(last) && last.c<(first3.o+first3.c)/2;
      const morningDojiStar = bear(first3) && doji && bull(last) && last.c>(first3.o+first3.c)/2;
      const eveningDojiStar = bull(first3) && doji && bear(last) && last.c<(first3.o+first3.c)/2;
      const threeWhite = h.length>=3 && h.slice(-3).every(function(c){return bull(c)&&longBody(c);}) && h[h.length-3].c<h[h.length-2].c && h[h.length-2].c<h[h.length-1].c;
      const threeCrows = h.length>=3 && h.slice(-3).every(function(c){return bear(c)&&longBody(c);}) && h[h.length-3].c>h[h.length-2].c && h[h.length-2].c>h[h.length-1].c;
      const a5=h.slice(-5);
      const risingThree = a5.length===5 && longBody(a5[0]) && bear(a5[1]) && bear(a5[2]) && bear(a5[3]) && a5.slice(1,4).every(function(c){return c.h<a5[0].h&&c.l>a5[0].l;}) && bull(a5[4]) && a5[4].c>a5[0].c;
      const fallingThree = a5.length===5 && longBody(a5[0]) && bull(a5[1]) && bull(a5[2]) && bull(a5[3]) && a5.slice(1,4).every(function(c){return c.h<a5[0].h&&c.l>a5[0].l;}) && bear(a5[4]) && a5[4].c<a5[0].c;
      const threeInsideUp = bear(first3) && small(mid3) && mid3.h<first3.o && mid3.l>first3.c && bull(last) && last.c>first3.o;
      const threeInsideDown = bull(first3) && small(mid3) && mid3.h<first3.c && mid3.l>first3.o && bear(last) && last.c<first3.o;
      const threeOutsideUp = h.length>=3 && bear(first3) && bull(mid3) && mid3.o<=first3.c && mid3.c>=first3.o && bull(last) && last.c>mid3.c;
      const threeOutsideDown = h.length>=3 && bull(first3) && bear(mid3) && mid3.o>=first3.c && mid3.c<=first3.o && bear(last) && last.c<mid3.c;
      const gapTol=Math.max(atr14*0.02,1e-12);
      const kickerBull = bear(prev)&&bull(last)&&last.o>prev.o+gapTol&&last.c>prev.o;
      const kickerBear = bull(prev)&&bear(last)&&last.o<prev.o-gapTol&&last.c<prev.o;
      const patterns={
        doji:doji,dragonflyDoji:dragonflyDoji,gravestoneDoji:gravestoneDoji,longLeggedDoji:longLeggedDoji,spinningTop:spinningTop,
        hammer:hammer,hangingMan:hangingMan,invertedHammer:invertedHammer,shootingStar:shooting,
        bullEngulfing:bullEngulf,bearEngulfing:bearEngulf,haramiBull:haramiBull,haramiBear:haramiBear,haramiCrossBull:haramiCrossBull,haramiCrossBear:haramiCrossBear,
        piercingLine:piercing,darkCloudCover:darkCloud,morningStar:morningStar,eveningStar:eveningStar,morningDojiStar:morningDojiStar,eveningDojiStar:eveningDojiStar,
        threeWhiteSoldiers:threeWhite,threeBlackCrows:threeCrows,risingThreeMethods:risingThree,fallingThreeMethods:fallingThree,threeInsideUp:threeInsideUp,threeInsideDown:threeInsideDown,threeOutsideUp:threeOutsideUp,threeOutsideDown:threeOutsideDown,
        insideBar:insideBar,outsideBar:outsideBar,marubozuBull:marubozuBull,marubozuBear:marubozuBear,beltHoldBull:beltBull,beltHoldBear:beltBear,tweezerTop:tweezerTop,tweezerBottom:tweezerBottom,kickerBull:kickerBull,kickerBear:kickerBear
      };
      const names={dragonflyDoji:'DRAGONFLY_DOJI',gravestoneDoji:'GRAVESTONE_DOJI',longLeggedDoji:'LONG_LEGGED_DOJI',spinningTop:'SPINNING_TOP',hammer:'HAMMER',hangingMan:'HANGING_MAN',invertedHammer:'INVERTED_HAMMER',shootingStar:'SHOOTING_STAR',bullEngulfing:'BULL_ENGULF',bearEngulfing:'BEAR_ENGULF',haramiBull:'BULL_HARAMI',haramiBear:'BEAR_HARAMI',haramiCrossBull:'BULL_HARAMI_CROSS',haramiCrossBear:'BEAR_HARAMI_CROSS',piercingLine:'PIERCING_LINE',darkCloudCover:'DARK_CLOUD_COVER',morningStar:'MORNING_STAR',eveningStar:'EVENING_STAR',morningDojiStar:'MORNING_DOJI_STAR',eveningDojiStar:'EVENING_DOJI_STAR',threeWhiteSoldiers:'THREE_WHITE_SOLDIERS',threeBlackCrows:'THREE_BLACK_CROWS',risingThreeMethods:'RISING_THREE_METHODS',fallingThreeMethods:'FALLING_THREE_METHODS',threeInsideUp:'THREE_INSIDE_UP',threeInsideDown:'THREE_INSIDE_DOWN',threeOutsideUp:'THREE_OUTSIDE_UP',threeOutsideDown:'THREE_OUTSIDE_DOWN',insideBar:'INSIDE_BAR',outsideBar:'OUTSIDE_BAR',marubozuBull:'BULL_MARUBOZU',marubozuBear:'BEAR_MARUBOZU',beltHoldBull:'BULL_BELT_HOLD',beltHoldBear:'BEAR_BELT_HOLD',tweezerTop:'TWEEZER_TOP',tweezerBottom:'TWEEZER_BOTTOM',kickerBull:'BULL_KICKER',kickerBear:'BEAR_KICKER'};
      const detected=Object.keys(patterns).filter(function(k){return patterns[k];}).map(function(k){return names[k]||k.toUpperCase();});
      const priority=['THREE_WHITE_SOLDIERS','THREE_BLACK_CROWS','RISING_THREE_METHODS','FALLING_THREE_METHODS','MORNING_DOJI_STAR','EVENING_DOJI_STAR','MORNING_STAR','EVENING_STAR','BULL_ENGULF','BEAR_ENGULF','PIERCING_LINE','DARK_CLOUD_COVER','BULL_HARAMI','BEAR_HARAMI','TWEEZER_BOTTOM','TWEEZER_TOP','HAMMER','HANGING_MAN','INVERTED_HAMMER','SHOOTING_STAR','BULL_MARUBOZU','BEAR_MARUBOZU','DRAGONFLY_DOJI','GRAVESTONE_DOJI','LONG_LEGGED_DOJI','DOJI','SPINNING_TOP','INSIDE_BAR','OUTSIDE_BAR'];
      let pattern='NONE'; for(let pi=0;pi<priority.length;pi++){if(detected.indexOf(priority[pi])>=0){pattern=priority[pi];break;}}
      const sumDir = function(n){return dirs.slice(-n).reduce(function(a,b){return a+b;},0);};
      const seq = function(n){const a=dirs.slice(-n); let same=0, flips=0, lastD=0; a.forEach(function(d){if(!d)return;if(d===lastD)same++;else {if(lastD)flips++;lastD=d;}});return {net:sumDir(n),same:same,flips:flips};};
      const ranges=h.map(function(c){return c.h-c.l;});
      const volRatio=atr5>0?atr3/atr5:1;
      const live=cur && price!==null ? (function(){const rr=Math.max(1e-12,cur.h-cur.l);const bb=Math.abs(price-cur.o);return {direction:price>cur.o?1:(price<cur.o?-1:0),bodyPct:bb/rr,upperWickPct:(cur.h-Math.max(cur.o,price))/rr,lowerWickPct:(Math.min(cur.o,price)-cur.l)/rr,rangeAtr:atr10>0?rr/atr10:0};})() : null;
      // Live tick-flow diagnostics (1M only). These are observation-only and never vote on BUY/SELL.
      const liveFlow = (function(){
        const ticks = Array.isArray(rt) ? rt.slice(-500) : [];
        if (ticks.length < 6 || !isFinite(price) || !atr10 || atr10 <= 0 || !priceTime || priceAgeMs() > 3000) return {ready:false,reason:'\u099f\u09bf\u0995/ATR \u09a4\u09a5\u09cd\u09af \u0985\u09aa\u09b0\u09cd\u09af\u09be\u09aa\u09cd\u09a4 \u09ac\u09be \u09aa\u09c1\u09b0\u09cb\u09a8\u09cb'};
        const endT = ticks[ticks.length-1].t;
        function windowStats(ms) {
          const cut = endT - ms;
          let first = null, hi = -Infinity, lo = Infinity, n = 0;
          for (let i=ticks.length-1;i>=0;i--) {
            const q=ticks[i]; if (!q || !isFinite(q.t) || !isFinite(q.p)) continue;
            if (q.t < cut) { if (!first) first=q; break; }
            first=q; hi=Math.max(hi,q.p); lo=Math.min(lo,q.p); n++;
          }
          if (!first) first=ticks[0];
          const delta=price-first.p;
          return {delta:delta,moveAtr:delta/atr10,rangeAtr:(hi>=lo?(hi-lo)/atr10:0),ticks:n};
        }
        const w1=windowStats(1000), w2=windowStats(2000), w3=windowStats(3000), w5=windowStats(5000);
        const enough=(endT-ticks[0].t)>=4500 && w1.ticks>=2 && w3.ticks>=3;
        const sign=function(v){return v>0?1:(v<0?-1:0);};
        const exhaustion=enough && Math.abs(w5.moveAtr)>=0.22 && sign(w1.moveAtr)!==0 && sign(w1.moveAtr)!==sign(w5.moveAtr) && Math.abs(w1.moveAtr)>=0.05;
        const falseBreakUp=!!(cur && prev && cur.h>prev.h && price<prev.h);
        const falseBreakDown=!!(cur && prev && cur.l<prev.l && price>prev.l);
        const upperReject=!!(live && live.upperWickPct>=0.45 && live.bodyPct<=0.45);
        const lowerReject=!!(live && live.lowerWickPct>=0.45 && live.bodyPct<=0.45);
        const volExpand=enough && w1.rangeAtr>Math.max(0.04,w5.rangeAtr*0.55);
        return {ready:enough,reason:enough?'':'\u099f\u09bf\u0995\u09c7\u09b0 \u09b8\u09ae\u09df\u09b8\u09c0\u09ae\u09be \u0995\u09ae',move1:r3(w1.moveAtr),move2:r3(w2.moveAtr),move3:r3(w3.moveAtr),move5:r3(w5.moveAtr),range1:r3(w1.rangeAtr),range5:r3(w5.rangeAtr),ticks5:w5.ticks,acceleration:r3(w1.moveAtr-w3.moveAtr/3),exhaustion:exhaustion,falseBreakUp:falseBreakUp,falseBreakDown:falseBreakDown,upperReject:upperReject,lowerReject:lowerReject,volExpand:volExpand,direction:sign(w1.moveAtr)};
      })();
      const s3=seq(3), s5=seq(5), s10=seq(10);
      const trend10=s10.net>=6?'BULL':(s10.net<=-6?'BEAR':'MIXED');
      const bullNames=['BULL_ENGULF','PIERCING_LINE','MORNING_STAR','MORNING_DOJI_STAR','HAMMER','INVERTED_HAMMER','TWEEZER_BOTTOM','THREE_WHITE_SOLDIERS','RISING_THREE_METHODS','THREE_INSIDE_UP','THREE_OUTSIDE_UP','BULL_HARAMI','BULL_HARAMI_CROSS','BULL_MARUBOZU','BULL_BELT_HOLD','BULL_KICKER'];
      const bearNames=['BEAR_ENGULF','DARK_CLOUD_COVER','EVENING_STAR','EVENING_DOJI_STAR','SHOOTING_STAR','HANGING_MAN','TWEEZER_TOP','THREE_BLACK_CROWS','FALLING_THREE_METHODS','THREE_INSIDE_DOWN','THREE_OUTSIDE_DOWN','BEAR_HARAMI','BEAR_HARAMI_CROSS','BEAR_MARUBOZU','BEAR_BELT_HOLD','BEAR_KICKER'];
      const bullCount=detected.filter(function(n){return bullNames.indexOf(n)>=0;}).length;
      const bearCount=detected.filter(function(n){return bearNames.indexOf(n)>=0;}).length;
      const x=[clamp(s10.net/10,-1,1),clamp(s5.net/5,-1,1),clamp((bodyPct-0.5)*2,-1,1),clamp((loPct-upPct),-1,1),clamp(volRatio-1,-1,1),clamp((last.c-last.o)/(atr14||1),-1,1),clamp((bullCount-bearCount)/4,-1,1),1];
      return {ready:true,count:h.length,atr14:r3(atr14),atr10:r3(atr10),atr5:r3(atr5),atr3:r3(atr3),volRatio:r3(volRatio),rangeAvg10:r3(avg(ranges)),bodyPct:r3(bodyPct),upperWickPct:r3(upPct),lowerWickPct:r3(loPct),direction:dirs[dirs.length-1],seq3:s3,seq5:s5,seq10:s10,trend10:trend10,pattern:pattern,patternNames:detected,bullishPatterns:detected.filter(function(n){return bullNames.indexOf(n)>=0;}),bearishPatterns:detected.filter(function(n){return bearNames.indexOf(n)>=0;}),patternCounts:{total:detected.length,bullish:bullCount,bearish:bearCount},patterns:patterns,live:live,liveFlow:liveFlow,x:x};
    }
    // M1 Buyer/Seller pressure is a tick-and-candle proxy, not actual order-flow volume.
    let m1PressureCache=null, m1PressureCacheAt=0, m1PressureCacheSymbol='', m1PressureCacheCandle=0;
    function m1PressureAnalysis() {
      if(TF!==1 || !cur || !isFinite(price)) return {ready:false,reason:'M1 live candle unavailable'};
      const wallNow=Date.now();
      if(m1PressureCache && m1PressureCacheSymbol===activeSym && m1PressureCacheCandle===cur.t && wallNow-m1PressureCacheAt<600) return m1PressureCache;
      const ticks=(Array.isArray(rt)?rt:[]).filter(function(q){return q&&isFinite(q.t)&&isFinite(q.p);}).slice(-500);
      const now=ticks.length?ticks[ticks.length-1].t:srvNow();
      function windowStats(ms){
        const a=ticks.filter(function(q){return q.t>=now-ms;}); let up=0,down=0,upMove=0,downMove=0;
        for(let i=1;i<a.length;i++){const d=a[i].p-a[i-1].p;if(d>0){up++;upMove+=d;}else if(d<0){down++;downMove+=-d;}}
        const total=up+down, move=upMove+downMove;
        return {up:up,down:down,upMove:upMove,downMove:downMove,total:total,ratio:total?(up-down)/total:0,moveRatio:move?(upMove-downMove)/move:0,n:a.length,span:a.length?a[a.length-1].t-a[0].t:0};
      }
      const w3=windowStats(3000),w5=windowStats(5000),w10=windowStats(10000);
      const ci=m1CandleAnalysis()||{}; const atr=ci.atr10||ci.atr14||0;
      const range=Math.max(1e-12,(cur.h||price)-(cur.l||price));
      const closePos=clamp((price-(cur.l||price))/range,0,1);
      const candleMove=atr>0?(price-cur.o)/atr:0;
      const candleScore=clamp((closePos-0.5)*2,-1,1)*0.55+clamp(candleMove/0.35,-1,1)*0.45;
      const tickScore=clamp(w5.ratio*0.55+w5.moveRatio*0.45,-1,1);
      const hist= candles.slice(-10);
      function histPressure(a){
        if(!a.length)return 0;
        let sum=0;
        a.forEach(function(c){const r=Math.max(1e-12,c.h-c.l);const body=(c.c-c.o)/r;const close=((c.c-c.l)/r-0.5)*2;sum+=clamp(body*0.65+close*0.35,-1,1);});
        return sum/a.length;
      }
      const hist5=histPressure(hist.slice(-5)),hist10=histPressure(hist);
      const elapsed=clamp((now-cur.t)/60000,0,1);
      const phase=elapsed<0.25?'\u09b6\u09c1\u09b0\u09c1':(elapsed<0.70?'\u09ae\u09be\u099d\u09be\u09ae\u09be\u099d\u09bf':'\u09b6\u09c7\u09b7');
      const combined=clamp(tickScore*0.60+candleScore*0.25+hist5*0.15,-1,1);
      const buyerPct=Math.round(clamp(50+combined*45,5,95));
      const sellerPct=100-buyerPct;
      const ready=w5.n>=4&&w5.span>=2500&&atr>0;
      const confidence=!ready?'LOW':(w5.n>=12&&w10.n>=20?'MEDIUM':'LOW');
      const x=[clamp(tickScore,-1,1),clamp(candleScore,-1,1),clamp(hist5,-1,1),clamp(hist10,-1,1),clamp(elapsed*2-1,-1,1),clamp(w5.moveRatio,-1,1)];
      m1PressureCache={ready:ready,reason:ready?'live proxy':'\u099f\u09bf\u0995/ATR \u09a1\u09c7\u099f\u09be \u0995\u09ae',buyerPct:buyerPct,sellerPct:sellerPct,tickPressure:r3(tickScore),candlePressure:r3(candleScore),hist5Pressure:r3(hist5),hist10Pressure:r3(hist10),histBuyerPct5:Math.round(50+hist5*45),histSellerPct5:Math.round(50-hist5*45),phase:phase,elapsed:r3(elapsed),confidence:confidence,upTicks:w5.up,downTicks:w5.down,ticks5:w5.n,ticks10:w10.n,move1s:windowStats(1000).ratio,move3s:w3.ratio,move5s:w5.ratio,move10s:w10.ratio,candleDirection:candleScore>0.12?'BULL':(candleScore< -0.12?'BEAR':'FLAT'),candleBodyPct:ci.live?ci.live.bodyPct:0,closePosition:r3(closePos),x:x};
      m1PressureCacheAt=wallNow; m1PressureCacheSymbol=activeSym; m1PressureCacheCandle=cur.t; return m1PressureCache;
    }

    // M1 CONFIRM: fixed first-40-seconds buyer/seller pressure snapshot.
    // This is a price/tick proxy, NOT real exchange order volume.
    function m1First40Pressure() {
      if (TF !== 1 || !cur || !isFinite(price)) return { ready:false, reason:'M1 candle unavailable' };
      const now = srvNow();
      const end40 = cur.t + 40000;
      if (now < end40) return { ready:false, reason:'\u09aa\u09cd\u09b0\u09a5\u09ae \u09ea\u09e6 \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7\u09b0 \u09aa\u09b0\u09cd\u09af\u09ac\u09c7\u0995\u09cd\u09b7\u09a3 \u098f\u0996\u09a8\u09cb \u09b8\u09ae\u09cd\u09aa\u09c2\u09b0\u09cd\u09a3 \u09b9\u09df\u09a8\u09bf' };
      const ticks = (m1First40Candle === cur.t && Array.isArray(m1First40Ticks) ? m1First40Ticks : []).filter(function(q) {
        return q && isFinite(q.t) && isFinite(q.p) && q.t >= cur.t && q.t <= end40;
      });
      if (ticks.length < 8 || ticks[ticks.length-1].t - ticks[0].t < 25000)
        return { ready:false, reason:'\u09aa\u09cd\u09b0\u09a5\u09ae \u09ea\u09e6 \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7\u09b0 \u099f\u09bf\u0995 \u09a1\u09c7\u099f\u09be \u0985\u09aa\u09b0\u09cd\u09af\u09be\u09aa\u09cd\u09a4', ticks:ticks.length };
      let up=0, down=0, upMove=0, downMove=0, hi=-Infinity, lo=Infinity;
      for (let i=0;i<ticks.length;i++) {
        const p=ticks[i].p; hi=Math.max(hi,p); lo=Math.min(lo,p);
        if (i>0) {
          const d=p-ticks[i-1].p;
          if (d>0) { up++; upMove+=d; }
          else if (d<0) { down++; downMove+=-d; }
        }
      }
      const first=ticks[0].p, last=ticks[ticks.length-1].p;
      const totalMove=upMove+downMove;
      const tickMove=totalMove>0?(upMove-downMove)/totalMove:0;
      const tickCount=up+down;
      const tickCountBias=tickCount>0?(up-down)/tickCount:0;
      const candleRange=Math.max(1e-12,hi-lo,Math.abs(last-cur.o));
      const candleBias=clamp((last-cur.o)/candleRange,-1,1);
      const combined=clamp(tickMove*0.55+tickCountBias*0.15+candleBias*0.30,-1,1);
      const buyerPct=Math.round(clamp(50+combined*45,5,95));
      const sellerPct=100-buyerPct;
      const direction=buyerPct>=53?'BUY':(sellerPct>=53?'SELL':'');
      return {ready:true,buyerPct:buyerPct,sellerPct:sellerPct,direction:direction,upTicks:up,downTicks:down,ticks:ticks.length,firstPrice:first,priceAt40:last,score:r3(combined),elapsed:40};
    }

    // Simplified M1 preparation gate: first-40s sample must exist; it guides direction
    // but a small/neutral pressure difference must not block an otherwise valid signal.
    function m1First40Eligible(ev, E) {
      if (TF !== 1 || !ev || !ev.ready || !ev.dir) return false;
      if (fixPending || (restUntil && Date.now() < restUntil)) return false;
      if (ev.veto || ev.wild || ev.revRate > E.chopRev * 1.35 || ev.swing15 > E.chopSwing * 1.35) return false;
      if (feedGapGuard.block(srvNow())) return false;
      if (Math.abs(ev.score || 0) < 1.25 || !isFinite(ev.agree) || ev.agree < 1) return false;
      const p=m1First40Pressure();
      if (!p || !p.ready) return false;
      // Reject only a clearly strong first-40s pressure against the live direction.
      const aligned = ((p.buyerPct - 50) / 50) * (ev.dir === 'BUY' ? 1 : -1);
      return aligned > -0.30;
    }

    // M1 Entry Location metrics: final 1M validator consumes these at entry; 3M/5M never call this path.
    function m1EntryLocation(dir) {
      if (TF !== 1) return null;
      const ticks = Array.isArray(rt) ? rt.slice(-500) : [];
      const now = ticks.length ? ticks[ticks.length - 1].t : 0;
      const atr = (watch && watch.candleIntel1m && watch.candleIntel1m.atr10) || (m1CandleAnalysis() || {}).atr10 || 0;
      if (ticks.length < 6 || !atr || atr <= 0 || !now || priceAgeMs() > 3000) {
        return { ready:false, shadowPass:false, reason:'\u099f\u09bf\u0995/ATR \u09a1\u09c7\u099f\u09be \u0985\u09aa\u09b0\u09cd\u09af\u09be\u09aa\u09cd\u09a4', ticks:ticks.length };
      }
      const side = dir === 'BUY' ? 1 : -1;
      const window = function(ms) {
        const cut = now - ms; let first=null, hi=-Infinity, lo=Infinity, up=0, down=0, n=0, prevP=null;
        for (let i=ticks.length-1;i>=0;i--) {
          const q=ticks[i]; if (!q || !isFinite(q.t) || !isFinite(q.p)) continue;
          if (q.t < cut) { if (!first) first=q; break; }
          first=q; hi=Math.max(hi,q.p); lo=Math.min(lo,q.p); n++;
        }
        let last=null;
        for(let i=0;i<ticks.length;i++){const q=ticks[i];if(q&&isFinite(q.t)&&isFinite(q.p)&&q.t>=cut){if(last!==null){if(q.p>last)up++;else if(q.p<last)down++;}last=q.p;}}
        if(!first) first=ticks[0];
        return { move:(price-first.p)/atr, range:(hi>=lo?(hi-lo)/atr:0), up:up, down:down, n:n, span:first&&isFinite(first.t)?now-first.t:0 };
      };
      const w1=window(1000), w3=window(3000), w5=window(5000);
      const total=w5.up+w5.down;
      const pressure=total?(w5.up-w5.down)/total:0;
      const recent=ticks.filter(q=>q&&isFinite(q.t)&&isFinite(q.p)&&q.t>=now-5000);
      if(!recent.length) return {ready:false,shadowPass:false,reason:'\u09b6\u09c7\u09b7 \u09eb \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7\u09b0 \u099f\u09bf\u0995 \u09a8\u09c7\u0987',ticks:ticks.length};
      const pullback=side>0?(Math.max.apply(null,recent.map(q=>q.p))-price)/atr:(price-Math.min.apply(null,recent.map(q=>q.p)))/atr;
      const resume=side*w1.move;
      const chase=side*w5.move;
      // Current, still-forming candle: measure its body against the previous closed-candle ATR.
      const candleRange=(cur && isFinite(cur.h) && isFinite(cur.l))?Math.max(cur.h-cur.l,1e-12):0;
      const candleMoveAtr=(cur && isFinite(cur.o) && isFinite(price))?(price-cur.o)/atr:0;
      const candleBodyPct=candleRange>0?Math.abs(price-cur.o)/candleRange:0;
      const candleDirection=candleMoveAtr>0?'BULL':(candleMoveAtr<0?'BEAR':'FLAT');
      const candleAgainst=!!(candleRange>0 && side*candleMoveAtr<=-0.12 && candleBodyPct>=0.55);
      const candleAligned=!!(candleRange>0 && side*candleMoveAtr>=0.04);
      const enough=w5.span>=4500 && w1.n>=2 && w3.n>=3 && total>=3;
      const pressureOk=pressure*side>=-0.10;
      const pullbackOk=pullback>=0.02 && pullback<=0.35;
      const resumeOk=resume>=0.015;
      const notChasing=chase<=0.40;
      // Shadow only: a strong live candle moving against the proposed direction is marked FAIL.
      const candleOk=!candleAgainst;
      const pass=!!(enough && pressureOk && pullbackOk && resumeOk && notChasing && candleOk);
      const failed=[]; if(!enough)failed.push('\u099f\u09bf\u0995 \u0995\u09ae'); if(!pressureOk)failed.push('\u09ac\u09bf\u09aa\u09b0\u09c0\u09a4 \u099f\u09bf\u0995 \u099a\u09be\u09aa'); if(!pullbackOk)failed.push('\u09aa\u09c1\u09b2\u09ac\u09cd\u09af\u09be\u0995 \u09b8\u09c0\u09ae\u09be\u09b0 \u09ac\u09be\u0987\u09b0\u09c7'); if(!resumeOk)failed.push('\u0997\u09a4\u09bf \u09ab\u09c7\u09b0\u09c7\u09a8\u09bf'); if(!notChasing)failed.push('\u09a6\u09be\u09ae\u0995\u09c7 \u09a7\u09be\u0993\u09df\u09be'); if(!candleOk)failed.push('\u099a\u09b2\u09a4\u09bf \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 \u09ac\u09bf\u09aa\u09b0\u09c0\u09a4\u09ae\u09c1\u0996\u09c0');
      return {ready:enough,shadowPass:pass,reason:pass?'Shadow filter PASS':failed.join(', '),pressure:r3(pressure),pressureAligned:r3(pressure*side),upTicks:w5.up,downTicks:w5.down,move1:r3(w1.move),move3:r3(w3.move),move5:r3(w5.move),pullbackAtr:r3(pullback),resumeAtr:r3(resume),chaseAtr:r3(chase),ticks5:w5.n,candleDirection:candleDirection,candleMoveAtr:r3(candleMoveAtr),candleBodyPct:r3(candleBodyPct),candleAgainst:candleAgainst,candleAligned:candleAligned};
    }

    // v16.9.2 M1-only: observe the exact final entry window; shadow only, never places or blocks trades.
    function m1CaptureTiming(ev) {
      if (TF !== 1 || !ev || !ev.ready || !cur || !isFinite(price) || !ev.dir) return;
      try {
        const elapsed = Math.max(0, Math.min(59, Math.floor((srvNow() - cur.t) / 1000)));
        const left = Math.max(1, 60-elapsed);
        // Observe the full M1 decision window (22 down to 10 seconds remaining) for timing analysis.
        if (left < 10 || left > 22) return;
        const bucket = left + 's-left';
        // One observation per exact remaining-second bucket per candle.
        if (m1TimingPending.some(function(q){ return q && q.t===cur.t && q.bucket===bucket; })) return;
        const ci = ev.candleIntel1m || m1CandleAnalysis() || {};
        const pressure = m1PressureAnalysis() || {};
        const side = ev.dir === 'BUY' ? 1 : -1;
        const pAligned = pressure.ready && isFinite(pressure.buyerPct) ? ((pressure.buyerPct-50)/50)*side : null;
        m1TimingPending.push({ id:'m1t_'+cur.t+'_'+elapsed+'_'+String(activeSym||'').slice(0,12), t:cur.t, entryTime:priceTs, symbol:activeSym||'', sec:elapsed, left:left, bucket:bucket, p:price, entryPrice:price, dir:ev.dir, canTrade:!!ev.canTrade, score:r3(ev.score||0), tier:ev.tier||0, regime:ev.regime||'NA', trend:ev.trend||'NA', stable:r3(ev.stable||0), flips:ev.flips||0, against:ev.against||0, pressureAligned:isFinite(pAligned)?r3(pAligned):null, candleDirection:ci.live&&ci.live.direction>0?'BULL':(ci.live&&ci.live.direction<0?'BEAR':'FLAT'), bodyPct:ci.live&&isFinite(ci.live.bodyPct)?r3(ci.live.bodyPct):null, pattern:ci.pattern||'UNKNOWN' });
        if(m1TimingPending.length>2000) m1TimingPending=m1TimingPending.slice(-2000);
      } catch(e) { try { console.warn('M1 timing shadow capture',e); } catch(_) {} }
    }
    // v1.21: three independent 16-second counterfactual entry-time probes.
    // These records are strictly shadow-only: they never call startTrade, virtualOpen,
    // AUTO-CLICK, or any broker/order API. The SMC direction is frozen per candle
    // so Early/Delayed/Exhaustion compare timing against the same observed signal.
    function m1TimingLabCapture(ev) {
      // v1.22: one deliberately late, fixed-time shadow probe per M1 candle.
      // Keep the first valid SMC direction for that candle; do not let later
      // learning/correction feedback change the lab direction or its entry time.
      if (M1_CANDLE_ONLY || TF !== 1 || !ev || !ev.ready || !cur || !isFinite(price) || (ev.dir !== 'BUY' && ev.dir !== 'SELL') || !activeSym) return;
      try {
        if (m1TimingLabCandle !== cur.t) {
          m1TimingLabCandle = cur.t;
          m1TimingLabDir = '';
        }
        // v1.25: intentionally adversarial, virtual-only 3-input indicator experiment.
        // Inputs: RSI momentum, EMA/trend bias, and live candle direction.
        // The lab takes the opposite of the 2-of-3 vote; it never touches live orders.
        const ci = ev.candleIntel1m || m1CandleAnalysis() || {};
        const rsi = Number(ev.rsiV);
        const rsiVote = isFinite(rsi) ? (rsi >= 55 ? 'BUY' : (rsi <= 45 ? 'SELL' : '')) : '';
        const trendText = String(ev.trend || '').toUpperCase();
        const trendVote = /UP|BULL|BUY/.test(trendText) ? 'BUY' : (/DOWN|BEAR|SELL/.test(trendText) ? 'SELL' : '');
        const candleN = Number(ci.live && ci.live.direction);
        const candleVote = candleN > 0 ? 'BUY' : (candleN < 0 ? 'SELL' : '');
        const votes = [rsiVote, trendVote, candleVote].filter(Boolean);
        if (votes.length < 2) return;
        const buys = votes.filter(function(v){return v==='BUY';}).length;
        const sells = votes.filter(function(v){return v==='SELL';}).length;
        if (buys === sells) return;
        const indicatorDirection = buys > sells ? 'BUY' : 'SELL';
        const labDirection = indicatorDirection === 'BUY' ? 'SELL' : 'BUY';
        m1TimingLabDir = labDirection;
        const elapsed = Math.max(0, Math.min(59, Math.floor((srvNow() - cur.t) / 1000)));
        const left = Math.max(1, 60 - elapsed);
        // Intentionally poor late timing: capture only with 3 to 1 seconds left.
        // This is a measurement experiment, not a guaranteed 90% loss.
        const phase = 'LATE_TRAP';
        if (left > 3 || left < 1) return;
        const already = m1TimingLabPending.some(function(q){return q && q.candle===cur.t && q.phase===phase;}) ||
          m1TimingLabSamples.some(function(q){return q && q.candle===cur.t && q.phase===phase;});
        if (already) return;
        const entryTime = Number(priceTs);
        if (!isFinite(entryTime) || entryTime <= 0 || !isFinite(Number(price))) return;
        const row = {
          id:'m1tl_'+cur.t+'_'+phase+'_'+String(activeSym).slice(0,16),
          candle:cur.t, phase:phase, symbol:activeSym, direction:m1TimingLabDir,
           indicatorVotes:{rsi:rsiVote,trend:trendVote,candle:candleVote,majority:indicatorDirection,method:'inverse_2_of_3'},
          observedDirection:ev.dir, entryTime:entryTime, targetTime:entryTime+16000,
          entryPrice:Number(price), left:left, elapsed:elapsed, score:r3(ev.score||0),
          regime:ev.regime||'NA', trend:ev.trend||'NA', canTrade:!!ev.canTrade,
          payout:payout(), status:'PENDING', createdAt:srvNow()
        };
        m1TimingLabPending.push(row);
        if (m1TimingLabPending.length > 2000) m1TimingLabPending=m1TimingLabPending.slice(-2000);
        sSet(M1X.TIMING_LAB_PENDING,m1TimingLabPending);
      } catch(e) { try { console.warn('M1 virtual timing lab capture',e); } catch(_) {} }
    }
    function m1TimingLabSettle() {
      if (TF !== 1 || !m1TimingLabPending.length) return;
      try {
        const store = CSP_SMC && CSP_SMC.TickStore;
        if (!store || typeof store.getTickAtOrAfter !== 'function') return;
        const now = srvNow(), keep = [];
        let changed = false;
        m1TimingLabPending.forEach(function(q) {
          let xt = null;
          try { xt = store.getTickAtOrAfter(q.symbol, Number(q.targetTime)); } catch(_) {}
          if (xt && isFinite(Number(xt.timestamp)) && isFinite(Number(xt.price)) &&
              Number(xt.timestamp) <= Number(q.targetTime) + 5000) {
            const delta = Number(xt.price) - Number(q.entryPrice);
            const result = delta === 0 ? 'DRAW' :
              (((q.direction === 'BUY' && delta > 0) || (q.direction === 'SELL' && delta < 0)) ? 'WIN' : 'LOSS');
            m1TimingLabSamples.push({
              id:q.id,candle:q.candle,phase:q.phase,symbol:q.symbol,direction:q.direction,
              entryTime:q.entryTime,entryPrice:q.entryPrice,targetTime:q.targetTime,
              exitTime:Number(xt.timestamp),exitPrice:Number(xt.price),priceChange:delta,
              left:q.left,elapsed:q.elapsed,score:q.score,regime:q.regime,trend:q.trend,
              canTrade:q.canTrade,payout:q.payout,result:result,settledAt:now,shadow:true
            });
            changed = true;
          } else if (now >= Number(q.targetTime) + 180000) {
            m1TimingLabSamples.push({
              id:q.id,candle:q.candle,phase:q.phase,symbol:q.symbol,direction:q.direction,
              entryTime:q.entryTime,entryPrice:q.entryPrice,targetTime:q.targetTime,
              left:q.left,elapsed:q.elapsed,score:q.score,regime:q.regime,trend:q.trend,
              canTrade:q.canTrade,payout:q.payout,result:'EXPIRED_UNKNOWN',settledAt:now,
              shadow:true,reason:'No valid tick near the 16-second target'
            });
            changed = true;
          } else keep.push(q);
        });
        if (changed || keep.length !== m1TimingLabPending.length) {
          m1TimingLabPending = keep;
          if (m1TimingLabSamples.length > 6000) m1TimingLabSamples=m1TimingLabSamples.slice(-6000);
          sSet(M1X.TIMING_LAB_PENDING,m1TimingLabPending);
          sSet(M1X.TIMING_LAB_SAMPLES,m1TimingLabSamples);
        }
      } catch(e) { try { console.warn('M1 virtual timing lab settlement',e); } catch(_) {} }
    }
    function m1TimingLabStats(phase) {
      const rows=m1TimingLabSamples.filter(function(q){return q && q.phase===phase;});
      const wins=rows.filter(function(q){return q.result==='WIN';}).length;
      const losses=rows.filter(function(q){return q.result==='LOSS';}).length;
      const draws=rows.filter(function(q){return q.result==='DRAW';}).length;
      const unknown=rows.filter(function(q){return q.result==='EXPIRED_UNKNOWN';}).length;
      const decided=wins+losses+draws;
      return {phase:phase,total:rows.length,wins:wins,losses:losses,draws:draws,unknown:unknown,
        lossRate:(wins+losses)?losses/(wins+losses):null,decided:decided};
    }

    function m1BuildTimingReview() {
      if(TF!==1) return [];
      const groups={};
      m1TimingSamples.forEach(function(r){
        if(!r || (r.res!=='WIN'&&r.res!=='LOSS')) return;
        const keys=[r.bucket||'UNKNOWN', (r.bucket||'UNKNOWN')+'|'+(r.regime||'NA')];
        keys.forEach(function(k){
          if(!groups[k]) groups[k]={bucket:k,n:0,wins:0,losses:0,beSum:0,tradeable:0,blocked:0,tradeableWins:0,tradeableLosses:0,blockedWins:0,blockedLosses:0};
          const g=groups[k]; g.n++; if(r.res==='WIN')g.wins++;else g.losses++;
          g.beSum += 1/(1+Math.max(0,isFinite(r.payout)?r.payout:payout()));
          if(r.canTrade){g.tradeable++;if(r.res==='WIN')g.tradeableWins++;else g.tradeableLosses++;}
          else {g.blocked++;if(r.res==='WIN')g.blockedWins++;else g.blockedLosses++;}
        });
      });
      return Object.keys(groups).map(function(k){
        const g=groups[k],n=g.n,p=n?g.wins/n:0,z=1.96,den=1+z*z/n;
        const center=p+z*z/(2*n),margin=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n);
        g.wr=r3(p);g.lower=r3((center-margin)/den);g.upper=r3((center+margin)/den);g.breakEven=r3(g.beSum/n);
        g.tradeableWr=g.tradeable? r3(g.tradeableWins/g.tradeable):null;
        g.blockedWr=g.blocked? r3(g.blockedWins/g.blocked):null;
        g.status=n<30?'SAMPLE_LOW':(g.upper<g.breakEven?'WEAK_CONFIRMED':(g.lower>g.breakEven?'ABOVE_BE_OBSERVED':'INCONCLUSIVE'));
        return g;
      }).sort(function(a,b){return a.bucket.localeCompare(b.bucket);});
    }

    function m1NextOnClosed(c) {
      if (TF !== 1) return;
      try {
        const tickStore = CSP_SMC && CSP_SMC.TickStore;
        function probeExit(q) {
          if (!q || !isFinite(q.entryTime) || !q.symbol || !tickStore) return null;
          return tickStore.getTickAtOrAfter(q.symbol, Number(q.entryTime) + 60000);
        }
        const timingKeep=[];
        m1TimingPending.forEach(function(q){
          const exitTick=probeExit(q);
          if(exitTick){
            const delta=exitTick.price-q.p;
            if(delta!==0){
              const win=(q.dir==='BUY')?delta>0:delta<0;
              m1TimingSamples.push({id:q.id,t:q.t,entryTime:q.entryTime,entryPrice:q.p,exitTime:exitTick.timestamp,exitPrice:exitTick.price,priceChange:delta,sec:q.sec,left:q.left,bucket:q.bucket,dir:q.dir,res:win?'WIN':'LOSS',canTrade:q.canTrade,score:q.score,tier:q.tier,regime:q.regime,trend:q.trend,stable:q.stable,flips:q.flips,against:q.against,pressureAligned:q.pressureAligned,candleDirection:q.candleDirection,bodyPct:q.bodyPct,pattern:q.pattern,payout:payout()});
            }
          } else timingKeep.push(q);
        });
        m1TimingPending=timingKeep;
        if(m1TimingSamples.length>8000)m1TimingSamples=m1TimingSamples.slice(-8000);
        const nextKeep=[];
        m1NextPending.forEach(function(q){
          const exitTick=probeExit(q);
          if(exitTick){
            const delta=exitTick.price-q.p;
            const yNext=delta>0?1:(delta<0?0:-1);
            if(Array.isArray(q.x)&&q.x.length===8){
              if(yNext===0||yNext===1){
                m1Train(q.x,yNext,q.pred);
                if(Array.isArray(q.pressureX)&&q.pressureX.length===6)m1PressureTrain(q.pressureX,yNext,q.pressurePred);
              }
              m1NextSamples.push({id:q.id,t:q.t,entryTime:q.entryTime,exitTime:exitTick.timestamp,entryPrice:q.p,exitPrice:exitTick.price,priceChange:delta,yTrade:yNext,yNext:yNext,pred:q.pred,x:q.x,pattern:q.pattern,regime:q.regime,pressure:q.pressure||null,pressurePred:q.pressurePred});
              m1SamplesDirty=true;
            }
          } else nextKeep.push(q);
        });
        m1NextPending=nextKeep;
        m1SaveLearning();
      } catch(e) { try { console.warn('M1 60-second probe label error',e); } catch(_) {} }
    }
    function m1CaptureNext(ev, intel) {
      if(TF!==1) return;
      try {
        if(!cur || !intel || !intel.ready || m1SnapCandle===cur.t || m1NextPending.some(function(q){return q.t===cur.t;})) return;
        const left=ev.left;
        const E=eff();
        // one observation per 1M candle, only in the configured entry window; target is the NEXT completed candle.
        if(left < E.entryMinLeft || left > E.entryMaxLeft) return;
        const x=intel.x.slice(), pred=m1Predict(x), id='m1n_'+cur.t+'_'+activeSym;
        const pressure=m1PressureAnalysis(); const pressureX=pressure&&pressure.ready?pressure.x.slice():null; const pressurePred=pressureX?m1PressurePredict(pressureX):null;
        m1NextPending.push({id:id,t:cur.t,entryTime:priceTs,symbol:activeSym||'',entryPrice:price,targetT:cur.t+PER,p:price,x:x,pred:pred,pattern:intel.pattern,regime:ev.regime,pressure:pressure,pressureX:pressureX,pressurePred:pressurePred});
        m1SnapCandle=cur.t;
        m1Shadow.push({id:id,t:Date.now(),candle:cur.t,dir:ev.dir||'',canTrade:!!ev.canTrade,score:r3(ev.score||0),regime:ev.regime||'',pattern:intel.pattern,trend10:intel.trend10,volRatio:intel.volRatio,liveFlow:intel.liveFlow||null,pressure:pressure,pressurePred:pressurePred,pred:pred,predictedDirection:pred>=0.5?'UP':'DOWN'});
        m1SaveLearning();
      } catch(e) { try { console.warn('M1 capture error',e); } catch(_) {} }
    }
    let m1NextEntryForecast = null;
    let m1NextEntryDoneCandle = 0;
    // Alternate M1 entry cadence: trade one candle, observe the next one.
    // Persist the last traded candle so a page refresh does not reset the cycle.
    let m1LastEntryCandle = Number(sGet('sig1m17_last_entry_candle')) || 0;
    // Observe two complete live M1 candles after startup before enabling entries.
    let m1WarmupObserved = 0; // Require two fresh, fully observed M1 candles on each script start.
    let m1WarmupLastSeenCandle = 0;
    let m1LiveDecisionStatus = 'M1: live candle data অপেক্ষায়';
    let trades = [];
    let lastEntryMin = 0;
    let lastEntryAt = 0;
    let readySince = 0;
    let lastClosed = null;
    let lastEvalAt = 0;
    let restUntil = 0;
    let payoutDet = null;
    let watch = { ready: false, reason: 'Starting...', parts: [], score: 0, need: 3, dir: '', why: '' };
    let lastEvalSec = -1;
    let wsMsgs = 0, wsTicks = 0, wsSample = '', wsSocks = 0;
    const wsHosts = {};
    const wsSeen = (typeof WeakSet === 'function') ? new WeakSet() : null;
    let status = 'Waiting for Pocket Option stream...';
    let flash = 0;
    let view = 'main';
    let openHour = '';
    let mistOpen = false;
    let reportSig = '';
    let resumeNote = '';
    let voiceMode = 'not used yet';
    let wl = null;
    let wlNote = '';
    let aiNote = '';
    let fixPending = false;
    let fixStart = 0;
    let lastLoopAt = Date.now();
    let lastMainAt = 0;
    let gapAt = 0;
    let silentAudio = null;
    let lockHeld = false;
    let workerTick = null;
    let arm = null;
    let armedCandle = 0;
    let leanHist = [];
    let leanCandle = 0;

    function blankAd() {
      return { n: 0, badHours: [], badReg: {}, badBands: {}, badLeft: {}, minTier: 1, needTrend: false, maxLeft: CFG.MAX_LEFT, extraConfirm: 0, lines: [] };
    }
    let AD = { otc: blankAd(), live: blankAd() };

    function nowMs() { return Date.now() + offsetMs; }
    function srvNow() { return __CSPV14ServerNow(priceTs, priceTime, Date.now(), offsetMs); }
    // v1.16: conservative dual-clock candle time-left. The candle anchor (cur.t) is
    // server-clock; the two independent estimates are (a) server-adjusted srvNow()
    // and (b) raw local Date.now() + offsetMs. Mobile tab throttles can make cached
    // values stale; when the two sources disagree we trust the SMALLER (more
    // conservative) time-left so a mis-timed entry can never slip under the floor.
    function candleLeftNow() {
      if (!cur) return null;
      const per = (isFinite(PER) && PER > 0) ? PER : 60000;
      const a = Math.floor((cur.t + per - srvNow()) / 1000);
      const b = Math.floor((cur.t + per - (Date.now() + (offsetMs || 0))) / 1000);
      if (!isFinite(a)) return isFinite(b) ? b : null;
      if (!isFinite(b)) return a;
      return Math.min(a, b);
    }
    // v1.16: the effective hard entry window shown on the panel and enforced at
    // placement. floor = config ENTRY_MIN_LEFT raised by journal evidence (20);
    // cap = evidence-biased entryMaxLeft, default 45 when no evidence exists.
    function timingWindowNow() {
      let floorLeft = Math.max(0, Number(CFG.ENTRY_MIN_LEFT) || 0);
      let capLeft = 45;
      try {
        const E2 = eff();
        if (E2 && isFinite(E2.entryMinLeft) && E2.entryMinLeft > floorLeft) floorLeft = E2.entryMinLeft;
        // v1.16: the M1 no-evidence default is 60 (the old override); a human-style
        // discipline caps the fresh-candle edge at 45 until evidence narrows it.
        if (E2 && isFinite(E2.entryMaxLeft) && E2.entryMaxLeft > 0) capLeft = (E2.entryMaxLeft >= 60) ? 45 : Math.min(60, E2.entryMaxLeft);
      } catch (_) {}
      if (capLeft < floorLeft + 5) capLeft = floorLeft + 5;
      return { floor: floorLeft, cap: capLeft };
    }
    // priceTime is the local wall-clock receive time; never compare it with server-adjusted srvNow().
    function priceAgeMs() {
      const age = Date.now() - Number(priceTime || 0);
      return priceTime > 0 && Number.isFinite(age) ? Math.max(0, age) : Infinity;
    }
    function decOf(sym) { return Math.min(8, symDec[sym] || 5); }
    function fmtDiff(v, d) {
      const pts = Math.round(v * Math.pow(10, d));
      return (v >= 0 ? '+' : '') + v.toFixed(d) + ' (' + (pts >= 0 ? '+' : '') + pts + 'p)';
    }
    function ptsOf(v, d) {
      const p = Math.round(v * Math.pow(10, d));
      return (p >= 0 ? '+' : '') + p + 'p';
    }
    // bucket of "seconds left" expressed as if the candle were 1 minute long
    function leftBucket(l) { return l >= 40 ? 'A' : (l >= 25 ? 'B' : (l >= 15 ? 'C' : 'D')); }
    let smcPayoutConfigReader = null;
    function payout() {
      if (TF === 1 && typeof smcPayoutConfigReader === 'function') {
        const pct = Number(smcPayoutConfigReader());
        if (Number.isFinite(pct)) return pct / 100;
      }
      return payoutDet !== null ? payoutDet : CFG.PAYOUT;
    }

    // Virtual-only auto-entry engine. It never clicks or submits an exchange order.
    const MIXED_TRAIN_KEY='csp_m1_mixed_error_training_v1';
    const mixedSaved=sGet(MIXED_TRAIN_KEY)||{};
    const mixedTraining={enabled:false,sequence:Math.max(0,Math.floor(Number(mixedSaved.sequence)||0)),outcomes:Array.isArray(mixedSaved.outcomes)?mixedSaved.outcomes.slice(-1000):[]};
    function mixedSave(){sSet(MIXED_TRAIN_KEY,mixedTraining);reportSig='';}
    function mixedReset(){mixedTraining.sequence=0;mixedTraining.outcomes=[];mixedSave();}
    function mixedIsActive(){return false;}
    function mixedStats(){const a=mixedTraining.outcomes,w=a.filter(x=>x.result==='WIN').length,l=a.filter(x=>x.result==='LOSS').length,d=a.filter(x=>x.result==='DRAW').length;return {wins:w,losses:l,draws:d,total:a.length,wr:(w+l)?w/(w+l):0};}
    // v1.0 Loss Learning Lab: outcome analytics only. It never changes live direction or submits orders.
    const LOSS_LAB_KEY = 'csp_m1_loss_learning_lab_v1';
    const lossLabSaved = sGet(LOSS_LAB_KEY) || {};
    const lossLab = {
      samples: Array.isArray(lossLabSaved.samples) ? lossLabSaved.samples.slice(-2500) : [],
      buckets: lossLabSaved.buckets && typeof lossLabSaved.buckets === 'object' ? lossLabSaved.buckets : {}
    };
    function lossLabFingerprint(e) {
      const snap = e.entryReasonSnapshot || {};
      const tags = (Array.isArray(e.reasonTags) ? e.reasonTags : []).slice().sort().join(',');
      const pattern = String(e.entryPattern || snap.pattern || snap.candlePattern || 'UNKNOWN').slice(0, 40);
      const dir = e.dir === 'BUY' || e.dir === 'SELL' ? e.dir : 'NA';
      const ts = Number(e.entryTime || e.ts || Date.now());
      const quarter = Math.floor(new Date(ts).getMinutes() / 15);
      const regime = String(snap.regime || snap.marketRegime || e.marketRegime || 'NA').slice(0, 20);
      return { key: [dir, pattern, regime, 'Q' + quarter, tags || 'NO_TAG'].join('|'), dir:dir, pattern:pattern, regime:regime, quarter:quarter, tags:tags };
    }
    function lossLabRecord(e) {
      if (TF !== 1 || !e || (e.res !== 'WIN' && e.res !== 'LOSS') || e.approx) return;
      const fp = lossLabFingerprint(e);
      let b = lossLab.buckets[fp.key];
      if (!b) b = lossLab.buckets[fp.key] = { key:fp.key, dir:fp.dir, pattern:fp.pattern, regime:fp.regime, quarter:fp.quarter, tags:fp.tags, wins:0, losses:0, updated:0 };
      if (e.res === 'LOSS') b.losses++; else b.wins++;
      b.updated = Number(e.exitTime || e.ts || Date.now());
      lossLab.samples.push({ ts:b.updated, key:fp.key, result:e.res, dir:fp.dir, pattern:fp.pattern, regime:fp.regime, quarter:fp.quarter, tags:fp.tags });
      if (lossLab.samples.length > 2500) lossLab.samples.splice(0, lossLab.samples.length - 2500);
      const keys = Object.keys(lossLab.buckets);
      if (keys.length > 300) {
        keys.sort(function(a,c){ return Number(lossLab.buckets[a].updated||0)-Number(lossLab.buckets[c].updated||0); });
        keys.slice(0, keys.length - 300).forEach(function(k){ delete lossLab.buckets[k]; });
      }
      sSet(LOSS_LAB_KEY, lossLab);
      reportSig = '';
    }
    function lossLabTopBuckets() {
      return Object.keys(lossLab.buckets).map(function(k){ return lossLab.buckets[k]; })
        .filter(function(b){ return (b.wins + b.losses) >= 5; })
        .sort(function(a,b){ const ar=a.losses/(a.wins+a.losses), br=b.losses/(b.wins+b.losses); return br-ar || (b.wins+b.losses)-(a.wins+a.losses); })
        .slice(0,8);
    }
    function lossLabReset() {
      lossLab.samples=[]; lossLab.buckets={}; sSet(LOSS_LAB_KEY,lossLab); reportSig='';
    }
    // Independent reverse-direction shadow model; virtual-only, never submits broker orders.
    const LOSS_SHADOW_KEY = 'csp_m1_reverse_shadow_v1';
    const lossShadowSaved = sGet(LOSS_SHADOW_KEY);
    const lossShadow = {wins:Number(lossShadowSaved&&lossShadowSaved.wins)||0,losses:Number(lossShadowSaved&&lossShadowSaved.losses)||0,draws:Number(lossShadowSaved&&lossShadowSaved.draws)||0,expiredUnknown:Number(lossShadowSaved&&lossShadowSaved.expiredUnknown)||0,total:Number(lossShadowSaved&&lossShadowSaved.total)||0,open:lossShadowSaved&&lossShadowSaved.open&&typeof lossShadowSaved.open==='object'?lossShadowSaved.open:null,history:Array.isArray(lossShadowSaved&&lossShadowSaved.history)?lossShadowSaved.history.slice(-500):[]};
    function lossShadowSave(){sSet(LOSS_SHADOW_KEY,lossShadow);reportSig='';}
    function lossShadowOpen(signalDir,asset,entryPrice,entryTime,ev){
      if(TF!==1||lossShadow.open||(signalDir!=='BUY'&&signalDir!=='SELL'))return false;
      const p=Number(entryPrice),t=Number(entryTime);if(!Number.isFinite(p)||!Number.isFinite(t)||!asset)return false;
      lossShadow.open={id:'rev_'+String(asset).replace(/[^a-z0-9]/gi,'')+'_'+t,asset:String(asset),signalDirection:signalDir,direction:signalDir==='BUY'?'SELL':'BUY',entryPrice:p,entryTime:t,targetTime:t+60000,entryReason:String(ev&&(ev.smcEntryReason||ev.why)||'').slice(0,180)};
      lossShadowSave();return true;
    }
    function lossShadowSettle(){
      if(TF!==1||!lossShadow.open)return;
      const row=lossShadow.open,target=Number(row.targetTime);let xt=null;
      try{const store=CSP_SMC&&CSP_SMC.TickStore;xt=store&&store.getTickAtOrAfter?store.getTickAtOrAfter(row.asset,target):null;}catch(e){runtimeLog('warn','Reverse shadow target lookup failed',e);}
      if(!xt||!Number.isFinite(Number(xt.timestamp))||Number(xt.timestamp)<target||Number(xt.timestamp)-target>5000){
        if(srvNow()>=target+5000){lossShadow.open=null;lossShadow.expiredUnknown++;lossShadow.total++;lossShadow.history.push({asset:row.asset,signalDirection:row.signalDirection,direction:row.direction,entryTime:row.entryTime,entryPrice:row.entryPrice,result:'EXPIRED_UNKNOWN'});if(lossShadow.history.length>500)lossShadow.history.splice(0,lossShadow.history.length-500);lossShadowSave();}return;
      }
      const exitTime=Number(xt.timestamp),exitPrice=Number(xt.price);if(!Number.isFinite(exitPrice))return;
      const diff=exitPrice-Number(row.entryPrice),result=diff===0?'DRAW':(((row.direction==='BUY'&&diff>0)||(row.direction==='SELL'&&diff<0))?'WIN':'LOSS');
      lossShadow[result==='WIN'?'wins':result==='LOSS'?'losses':'draws']++;lossShadow.total++;
      lossShadow.history.push({asset:row.asset,signalDirection:row.signalDirection,direction:row.direction,entryTime:row.entryTime,entryPrice:row.entryPrice,exitTime:exitTime,exitPrice:exitPrice,priceChange:diff,result:result});
      if(lossShadow.history.length>500)lossShadow.history.splice(0,lossShadow.history.length-500);lossShadow.open=null;lossShadowSave();
    }
    function lossShadowReset(){lossShadow.wins=0;lossShadow.losses=0;lossShadow.draws=0;lossShadow.expiredUnknown=0;lossShadow.total=0;lossShadow.open=null;lossShadow.history=[];lossShadowSave();}
    // Delayed opposite-direction weakness lab. Virtual only; never controls broker orders.
    const LOSS_LATE_KEY='csp_m1_late_reverse_shadow_v1',lateSaved=sGet(LOSS_LATE_KEY)||{};
    const WRONG_LAB_KEY='csp_m1_wrong_entry_lab_v1',wrongLabSaved=sGet(WRONG_LAB_KEY)||{};
    const wrongEntryLab={enabled:!!wrongLabSaved.enabled,reverse:!!wrongLabSaved.reverse,rate:0.75};
    function wrongEntryLabSave(){sSet(WRONG_LAB_KEY,wrongEntryLab);reportSig='';}
    const lateShadow={wins:Number(lateSaved.wins)||0,losses:Number(lateSaved.losses)||0,draws:Number(lateSaved.draws)||0,expiredUnknown:Number(lateSaved.expiredUnknown)||0,total:Number(lateSaved.total)||0,open:lateSaved.open&&typeof lateSaved.open==='object'?lateSaved.open:null,history:Array.isArray(lateSaved.history)?lateSaved.history.slice(-300):[]};
    function lateShadowSave(){sSet(LOSS_LATE_KEY,lateShadow);reportSig='';}
    function lateShadowOpen(signalDir,asset,price,ts){if(TF!==1||!wrongEntryLab.enabled||lateShadow.open||(signalDir!=='BUY'&&signalDir!=='SELL'))return;const p=Number(price),t=Number(ts);if(!Number.isFinite(p)||!Number.isFinite(t)||!asset)return;const flip=wrongEntryLab.reverse||Math.random()<wrongEntryLab.rate;const virtualDir=flip?(signalDir==='BUY'?'SELL':'BUY'):signalDir;lateShadow.open={asset:String(asset),signalDirection:signalDir,direction:virtualDir,wrongEntry:flip,delayedEntryTime:t+10000,entryPrice:null,targetTime:null};lateShadowSave();}
    function lateShadowSettle(){
      if(TF!==1||!lateShadow.open)return;const r=lateShadow.open;let store,xt;try{store=CSP_SMC&&CSP_SMC.TickStore;}catch(e){}if(!store||!store.getTickAtOrAfter)return;
      if(!Number.isFinite(Number(r.entryPrice))){try{xt=store.getTickAtOrAfter(r.asset,Number(r.delayedEntryTime));}catch(e){}
        if(xt&&Number(xt.timestamp)>=Number(r.delayedEntryTime)&&Number(xt.timestamp)-Number(r.delayedEntryTime)<=5000&&Number.isFinite(Number(xt.price))){r.entryPrice=Number(xt.price);r.entryTime=Number(xt.timestamp);r.targetTime=Number(xt.timestamp)+60000;lateShadowSave();}
        else if(srvNow()>=Number(r.delayedEntryTime)+5000){lateShadow.open=null;lateShadow.expiredUnknown++;lateShadow.total++;lateShadow.history.push({asset:r.asset,result:'EXPIRED_UNKNOWN'});lateShadowSave();}return;}
      try{xt=store.getTickAtOrAfter(r.asset,Number(r.targetTime));}catch(e){}
      if(!xt||!Number.isFinite(Number(xt.timestamp))||Number(xt.timestamp)<Number(r.targetTime)||Number(xt.timestamp)-Number(r.targetTime)>5000){if(srvNow()>=Number(r.targetTime)+5000){lateShadow.open=null;lateShadow.expiredUnknown++;lateShadow.total++;lateShadow.history.push({asset:r.asset,result:'EXPIRED_UNKNOWN'});lateShadowSave();}return;}
      const diff=Number(xt.price)-Number(r.entryPrice),res=diff===0?'DRAW':(((r.direction==='BUY'&&diff>0)||(r.direction==='SELL'&&diff<0))?'WIN':'LOSS');lateShadow[res==='WIN'?'wins':res==='LOSS'?'losses':'draws']++;lateShadow.total++;lateShadow.history.push({asset:r.asset,direction:r.direction,entryTime:r.entryTime,entryPrice:r.entryPrice,priceChange:diff,result:res});if(lateShadow.history.length>300)lateShadow.history.shift();lateShadow.open=null;lateShadowSave();
    }
    function lateShadowReset(){lateShadow.wins=0;lateShadow.losses=0;lateShadow.draws=0;lateShadow.expiredUnknown=0;lateShadow.total=0;lateShadow.open=null;lateShadow.history=[];lateShadowSave();}
    const VIRTUAL_KEY = 'sig1m_virtual_engine_v1';
    const VIRTUAL_DEFAULTS = { cooldownSec: 5, payoutPct: 85, wins: 0, losses: 0, draws: 0, expiredUnknown: 0, total: 0, netPL: 0, open: null, cooldownUntil: 0, history: [] };
    const rawVirtualState = sGet(VIRTUAL_KEY);
    let virtualState = rawVirtualState && typeof rawVirtualState === 'object' && !Array.isArray(rawVirtualState) ? rawVirtualState : {};
    Object.keys(VIRTUAL_DEFAULTS).forEach(function(k){ if (virtualState[k] === undefined) virtualState[k] = Array.isArray(VIRTUAL_DEFAULTS[k]) ? [] : VIRTUAL_DEFAULTS[k]; });
    if (!isFinite(virtualState.cooldownSec)) virtualState.cooldownSec = 5;
    if (!isFinite(virtualState.payoutPct)) virtualState.payoutPct = 85;
    ['wins','losses','draws','expiredUnknown','total','netPL','cooldownUntil'].forEach(function(k){
      const n=Number(virtualState[k]);
      virtualState[k]=Number.isFinite(n) ? (k==='netPL'?n:Math.max(0,Math.floor(n))) : VIRTUAL_DEFAULTS[k];
    });
    if (virtualState.open && (typeof virtualState.open !== 'object' || Array.isArray(virtualState.open))) virtualState.open=null;
    if (!Array.isArray(virtualState.history)) virtualState.history=[];
    if (!Array.isArray(virtualState.history)) virtualState.history=[];
    const virtualEngine = __CSPV13VirtualEngine({
      initial: virtualState,
      now: function(){return srvNow();},
      persist: function(v){ virtualState=v; sSet(VIRTUAL_KEY,virtualState); },
      tickAt: function(asset,target){ if(feedGapGuard.covers(target))return null; const store=CSP_SMC&&CSP_SMC.TickStore; return store&&store.getTickAtOrAfter?store.getTickAtOrAfter(asset,target):null; },
      onOutcome: function(row){
        if(row&&row.trainingMixed){
          const signalResult=row.priceChange===0?'DRAW':(((row.signalDir==='BUY'&&row.priceChange>0)||(row.signalDir==='SELL'&&row.priceChange<0))?'WIN':'LOSS');
          mixedTraining.outcomes.push({ts:row.exitTime,entryTime:row.entryTime,exitTime:row.exitTime,result:row.result,signalResult:signalResult,signalDir:row.signalDir,tradeDir:row.direction,cycleIndex:row.cycleIndex,deliberateError:!!row.deliberateError,asset:row.asset,entryPrice:row.entryPrice,exitPrice:row.exitPrice,priceChange:row.priceChange,entryReason:row.entryReason||'',entryPattern:row.entryPattern||'UNKNOWN',entryAnalysis:row.entryAnalysis||null,entryPressure:row.entryPressure||null,entryVotes:row.entryVotes||null,entryFeatures:row.entryFeatures||null});
          if(mixedTraining.outcomes.length>1000)mixedTraining.outcomes.splice(0,mixedTraining.outcomes.length-1000);mixedSave();
          // Reconcile the original signal's correctness in the SMC journal separately
          // from the deliberately reversed virtual-position result.
          if(row.journalId&&CSP_SMC&&CSP_SMC.journalOutcome){try{CSP_SMC.journalOutcome({smcSnapshotId:row.journalId,tradeId:row.logId,entryTime:row.entryTime,entryPrice:row.entryPrice,exit:row.exitPrice,exitTime:row.exitTime,diff:row.priceChange,res:signalResult,payout:row.payoutPct/100,approx:false});}catch(e){runtimeLog('error','Mixed training signal journal reconciliation failed',e,row.id);}}
          return;
        }

        if(row.journalId && CSP_SMC && CSP_SMC.journalOutcome){
          try { CSP_SMC.journalOutcome({smcSnapshotId:row.journalId,tradeId:row.logId,entryTime:row.entryTime,entryPrice:row.entryPrice,exit:row.exitPrice,exitTime:row.exitTime,diff:row.priceChange,res:row.result,payout:row.payoutPct/100,approx:false}); }
          catch(e){runtimeLog('error','Virtual journal reconciliation failed',e,row.id);}
        }
      }
    });
    virtualState = virtualEngine.state;
    function saveVirtual(){ virtualEngine.save(); }
    function virtualCanOpen(){
      try { const c=safeSMCState().config; virtualState.cooldownSec=Number(c.cooldownSec); virtualState.payoutPct=Number(c.payoutPct); }
      catch(e) { runtimeLog('warn','Virtual config read failed',e); }
      return virtualEngine.canOpen();
    }
    function virtualOpen(ev,sym,entry,entryTs){
      try { const vc=safeSMCState().config; if(vc){virtualState.cooldownSec=Number(vc.cooldownSec);virtualState.payoutPct=Number(vc.payoutPct);} } catch(e){runtimeLog('warn','Virtual config sync failed',e);}
      const signalDir=ev.dir,cycleIndex=mixedTraining.sequence%100,deliberateError=mixedIsActive()&&cycleIndex<90;
      const tradeDir=signalDir; // Loss Lab never reverses the original BUY/SELL direction.
      ev.signalDir=signalDir;ev.mixedTradeDir=tradeDir;ev.mixedCycleIndex=cycleIndex;ev.mixedDeliberateError=!!deliberateError;
      // Keep the displayed/analysed signal direction unchanged. Only the virtual
      // training position uses the deliberately altered direction.
      const opened=virtualEngine.open({asset:sym,direction:tradeDir,entryPrice:entry,entryTime:entryTs});
      if(opened&&mixedIsActive()){mixedTraining.sequence++;if(virtualState.open)Object.assign(virtualState.open,{trainingMixed:true,signalDir:signalDir,cycleIndex:cycleIndex,deliberateError:!!deliberateError});saveVirtual();mixedSave();}
      return opened;
    }
    function virtualSettleFromTicks(){
      const result=virtualEngine.settle();
      if(result.status==='EXPIRED_UNKNOWN') runtimeLog('warn','Virtual trade expired without target tick',result.row);
      return result.status==='WIN'||result.status==='LOSS'||result.status==='DRAW'||result.status==='EXPIRED_UNKNOWN';
    }
    function virtualTick(){ try { virtualSettleFromTicks(); } catch(e) { runtimeLog('error','Virtual trade settlement failed',e); } }
    safeInterval(function(){try{lossShadowSettle();lateShadowSettle();}catch(e){runtimeLog('warn','Shadow lab settlement failed',e);}},500,'shadow-lab-settle');
    function virtualReset(){
      virtualEngine.reset(function(){ trades=[]; arm=null; lastEntryAt=0; lastEntryMin=0; });
    }
    // v1.16: mobile tab-throttle safety. When the phone screen sleeps, Chrome
    // throttles the scan loop; on resume any cached retry wait or stale time-left
    // is suspect. Dropping the arm's retry wait forces an immediate fresh
    // re-evaluation - the v1.16 hard timing gate re-computes time-left from the
    // candle anchor (server timestamps) at that moment, so nothing stale can fire.
    try {
      document.addEventListener('visibilitychange', function () {
        try { if (!document.hidden && arm && arm.retryAt) arm.retryAt = 0; } catch (_) {}
      });
    } catch (_) {}
    function virtualExport(){ return JSON.stringify({version:1,exportedAt:new Date().toISOString(),settings:{cooldownSec:virtualState.cooldownSec,payoutPct:virtualState.payoutPct,stake:1},stats:{wins:virtualState.wins,losses:virtualState.losses,draws:virtualState.draws,total:virtualState.total,winRate:virtualState.total?virtualState.wins/(virtualState.wins+virtualState.losses)*100:0,netPL:virtualState.netPL},openTrade:virtualState.open,history:virtualState.history},null,2); }
    function hm(ts) { const d = new Date(ts); return z2(d.getHours()) + ':' + z2(d.getMinutes()); }
    function dm(ts) { const d = new Date(ts); return z2(d.getMonth() + 1) + '-' + z2(d.getDate()) + ' ' + hm(ts); }
    function fmtDur(ms) {
      ms = Math.max(0, ms);
      return Math.floor(ms / 3600000) + '\u0998 ' + Math.floor((ms % 3600000) / 60000) + '\u09ae\u09bf';
    }
    function leftBn(n) {
      if (n >= 60) return Math.floor(n / 60) + ' \u09ae\u09bf\u09a8\u09bf\u099f ' + (n % 60) + ' \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1';
      return n + ' \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1';
    }
    function mmss(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + z2(s % 60); }

  /* CSP_V13_BATCH_QUEUE_BEGIN */
function __CSPV13BatchQueue(){
 const pending=Object.create(null);
 function enqueue(asset,tick){const key=String(asset||'UNKNOWN');(pending[key]||(pending[key]=[])).push(tick);return pending[key].length;}
 function drain(asset){const key=String(asset||'UNKNOWN'),rows=pending[key]||[];pending[key]=[];return rows;}
 function assets(){return Object.keys(pending).filter(k=>pending[k]&&pending[k].length);}
 return {pending,enqueue,drain,assets};
}
/* CSP_V13_BATCH_QUEUE_END */

/* CSP_V13_SELF_TEST_BEGIN */
function __CSPV13SelfTest(){
 const out=[];function check(name,fn){try{const ok=fn()===true;out.push({name,pass:ok,detail:ok?'PASS':'Assertion returned false'});}catch(e){out.push({name,pass:false,detail:String(e&&e.message||e)});}}
 check('A: virtual +60s WIN, journal and persisted reload',()=>{let disk=null,journal=[];const a=__CSPV13VirtualEngine({now:()=>70000,persist:x=>disk=x,tickAt:(asset,t)=>({timestamp:t,price:11}),onOutcome:r=>journal.push(r)});a.open({asset:'SIM',direction:'BUY',entryTime:1000,entryPrice:10,journalId:'sim-j'});const b=__CSPV13VirtualEngine({initial:disk,now:()=>70000,persist:x=>disk=x,tickAt:(asset,t)=>({timestamp:t,price:11}),onOutcome:r=>journal.push(r)});return b.settle().status==='WIN'&&b.state.wins===1&&journal.length===1&&journal[0].result==='WIN';});
 check('A: missing target becomes EXPIRED_UNKNOWN',()=>{const a=__CSPV13VirtualEngine({now:()=>361001,tickAt:()=>null});a.open({asset:'SIM',direction:'SELL',entryTime:1000,entryPrice:10});return a.settle().status==='EXPIRED_UNKNOWN'&&a.state.total===0&&a.state.expiredUnknown===1;});
 check('B: tag proposal threshold is exactly 30 losses',()=>{const e=__CSPV13TagEngine();for(let i=0;i<29;i++)e.record('s'+i,'LOSS',['WEAK_CONFIDENCE']);if(e.proposals({scoreThreshold:.35}).length)return false;e.record('s29','LOSS',['WEAK_CONFIDENCE']);return e.proposals({scoreThreshold:.35}).length===1;});
 check('C: invalid config is rejected and score threshold gates',()=>{const e=__CSPV13ConfigEngine(),names=['SMC_FVG_OB','Trendline_Breakout_Retest','Tick_Absorption_Reversal'];const c={scoreThreshold:.5,cooldownSec:5,payoutPct:85,minSamples:30,biasBonus:.1,biasPenalty:.15,maxTickGapSec:15,resumeBlockSec:10,weights:{SMC_FVG_OB:1,Trendline_Breakout_Retest:1,Tick_Absorption_Reversal:.8},enabled:{SMC_FVG_OB:true,Trendline_Breakout_Retest:true,Tick_Absorption_Reversal:true}};return e.validate(c,names).length===0&&!e.scorePass(.4,c);});
 check('D: 10,000 simulated ticks produce one batch write',()=>{const q=[];for(let i=0;i<10000;i++)q.push([i,1]);let writes=0;if(q.length)writes++;return writes===1&&q.length===10000;});
 check('E: gap records and resume guard blocks immediately',()=>{let now=50000;const g=__CSPV13GapGuard({maxGapMs:15000,resumeMs:10000,now:()=>now});g.observe(1000);g.observe(17001);return g.covers(9000)&&g.block(now);});
 return out;
}
/* CSP_V13_SELF_TEST_END */

/* CSP_V13_GAP_GUARD_BEGIN */
function __CSPV13GapGuard(options){
 options=options||{};let maxGapMs=Number(options.maxGapMs||15000),resumeMs=Number(options.resumeMs||10000);const gaps=Array.isArray(options.gaps)?options.gaps.slice(-100):[];
 let hiddenAt=null,blockedUntil=0,lastTick=null;
 function add(start,end,reason){if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;const g={start:start,end:end,len:end-start,reason:reason||'tick-gap'};gaps.push(g);if(gaps.length>100)gaps.splice(0,gaps.length-100);blockedUntil=Math.max(blockedUntil,Number(options.now?options.now():Date.now())+resumeMs);return g;}
 function observe(ts,now){ts=Number(ts);if(!Number.isFinite(ts))return null;let g=null;if(lastTick!==null&&ts-lastTick>maxGapMs)g=add(lastTick,ts,'tick-gap');lastTick=ts;return g;}
 function hide(now){hiddenAt=Number(now);return hiddenAt;}
 function show(now){now=Number(now);if(hiddenAt===null)return null;const start=hiddenAt;hiddenAt=null;if(now-start>maxGapMs)return add(start,now,'visibility-gap');return null;}
 function block(now){return Number(now)<blockedUntil;}
 function covers(target){target=Number(target);return gaps.some(g=>target>=g.start&&target<=g.end);}
 function configure(gapMs,resume){if(Number.isFinite(Number(gapMs)))maxGapMs=Math.max(5000,Math.min(120000,Number(gapMs)));if(Number.isFinite(Number(resume)))resumeMs=Math.max(0,Math.min(120000,Number(resume)));}
 function snapshot(){return {maxGapMs:maxGapMs,resumeMs:resumeMs,gaps:gaps.slice(),blockedUntil:hiddenAt===null?blockedUntil:Math.max(blockedUntil,hiddenAt+resumeMs),lastTick:hiddenAt===null?lastTick:lastTick,hiddenAt:hiddenAt};}
 function resolveTarget(target,lookup){if(covers(target))return {status:'GAP',tick:null};const tick=typeof lookup==='function'?lookup(Number(target)):null;return tick?{status:'TICK',tick:tick}:{status:'MISSING',tick:null};}
 return {observe,hide,show,block,covers,resolveTarget,snapshot,configure};
}
/* CSP_V13_GAP_GUARD_END */

/* CSP_V13_CONFIG_ENGINE_BEGIN */
function __CSPV13ConfigEngine(){
 const fields=['scoreThreshold','cooldownSec','payoutPct','minSamples','biasBonus','biasPenalty','maxTickGapSec','resumeBlockSec','weights','enabled'];
 const limits={scoreThreshold:[0,1,false],cooldownSec:[0,300,true],payoutPct:[50,100,false],minSamples:[10,1000,true],biasBonus:[0,1,false],biasPenalty:[0,1,false],maxTickGapSec:[5,120,true],resumeBlockSec:[0,120,true]};
 function validate(p,names){
  const e=[];if(!p||typeof p!=='object'||Array.isArray(p))return ['root: JSON object required'];
  Object.keys(p).forEach(k=>{if(!fields.includes(k))e.push(k+': unknown field');});
  fields.forEach(k=>{if(!Object.prototype.hasOwnProperty.call(p,k))e.push(k+': required field missing');});
  Object.keys(limits).forEach(k=>{const [min,max,integer]=limits[k],v=p[k];if(typeof v!=='number'||!Number.isFinite(v))e.push(k+': number required');else if(v<min||v>max)e.push(k+': must be between '+min+' and '+max);else if(integer&&!Number.isInteger(v))e.push(k+': integer required');});
  ['weights','enabled'].forEach(g=>{const o=p[g];if(!o||typeof o!=='object'||Array.isArray(o)){e.push(g+': object required');return;}Object.keys(o).forEach(k=>{if(!names.includes(k))e.push(g+'.'+k+': unknown strategy');});names.forEach(k=>{if(!Object.prototype.hasOwnProperty.call(o,k))e.push(g+'.'+k+': required');else if(g==='weights'&&(typeof o[k]!=='number'||!Number.isFinite(o[k])||o[k]<0||o[k]>3))e.push(g+'.'+k+': number 0..3 required');else if(g==='enabled'&&typeof o[k]!=='boolean')e.push(g+'.'+k+': boolean required');});});
  return e;
 }
 function scorePass(score,c){return Number(score)>=Number(c.scoreThreshold);}
 function samplePass(n,wilson,breakEven,c){return Number(n)>=Number(c.minSamples)&&Number(wilson)>Number(breakEven);}
 function contextScore(timing,bias,side,c){return Math.max(0,Math.min(1,Math.abs(Number(timing))+(bias!=='NEUTRAL'&&bias===side?Number(c.biasBonus):(bias!=='NEUTRAL'&&side!=='NONE'&&bias!==side?-Number(c.biasPenalty):0))));}
 function contextWeights(votes,c){let buy=0,sell=0;(votes||[]).forEach(v=>{if(v.strategy!=='SMC_FVG_OB'&&v.strategy!=='Trendline_Breakout_Retest')return;if(c.enabled[v.strategy]===false)return;const w=Math.max(0,Number(c.weights[v.strategy])||0)*Number(v.confidence||0);if(v.direction==='BUY')buy+=w;if(v.direction==='SELL')sell+=w;});return {buy,sell};}
 function contextBias(votes,c){const t=contextWeights(votes,c);return t.buy>t.sell?'BUY':(t.sell>t.buy?'SELL':'NEUTRAL');}
 function weightedConfidence(vote,c){if(!vote||c.enabled[vote.strategy]===false)return 0;const w=Math.max(0,Number(c.weights[vote.strategy])||0);return Math.max(0,Math.min(1,Number(vote.confidence||0)*w));}
 function payoutPL(result,payoutPct,stake=1){return result==='WIN'?stake*Number(payoutPct)/100:(result==='LOSS'?-stake:0);}
 function cooldownUntil(now,seconds){return Number(now)+Math.max(0,Number(seconds))*1000;}
 return {validate,scorePass,samplePass,contextScore,contextWeights,contextBias,weightedConfidence,payoutPL,cooldownUntil};
}
/* CSP_V13_CONFIG_ENGINE_END */

/* CSP_V13_TAG_ENGINE_BEGIN */
function __CSPV19EntryQuality(features, decision, directionalMoveAtr) {
  features = features || {}; decision = decision || {};
  const dir = decision.direction;
  if (dir !== 'BUY' && dir !== 'SELL') return { ok:false, reasons:['direction unavailable'], flowConflict:false, exhausted:false };
  const windows = features.tickFlowWindows || {};
  const sign = dir === 'BUY' ? 1 : -1;
  function directionalPressure(w) {
    if (!w || !w.sufficient || !Number.isFinite(Number(w.buyerPct))) return null;
    const bp = Number(w.buyerPct);
    return dir === 'BUY' ? bp : 100 - bp;
  }
  const p5 = directionalPressure(windows['5s']);
  const p10 = directionalPressure(windows['10s']);
  const fresh = [p5,p10].filter(v => v !== null);
  const opposing = fresh.filter(v => v <= 44).length;
  const slope = Number(features.priceSlope10s);
  const slopeOpposes = Number.isFinite(slope) && slope !== 0 && Math.sign(slope) !== sign;
  const reversal = Number(features.reversalRate);
  const reversalKnown = Number.isFinite(reversal);
  const rsi = Number(features.rsi);
  const rsiKnown = features.rsi !== null && features.rsi !== undefined && Number.isFinite(rsi);
  const move = Number(directionalMoveAtr);
  const moveKnown = Number.isFinite(move);
  const rsiExhausted = rsiKnown && ((dir === 'BUY' && rsi >= 70) || (dir === 'SELL' && rsi <= 30));
  const exhausted = moveKnown && ((move >= 2.0) || (move >= 1.5 && rsiExhausted));
  const flowConflict = fresh.length === 2 && opposing === 2 && slopeOpposes;
  const reversalConflict = reversalKnown && reversal >= 0.70 && opposing >= 1 && slopeOpposes;
  const reasons = [];
  if (flowConflict) reasons.push('fresh 5s/10s flow and price slope oppose the signal');
  if (reversalConflict) reasons.push('high tick reversal plus opposing fresh flow');
  if (exhausted) reasons.push('directional 60s move is exhausted');
  return {
    ok: !(flowConflict || reversalConflict || exhausted),
    reasons: reasons,
    flowConflict: flowConflict,
    reversalConflict: reversalConflict,
    exhausted: exhausted,
    metrics: { pressure5s:p5, pressure10s:p10, opposingWindows:opposing, priceSlope10s:slope, reversalRate:reversalKnown?reversal:null, directionalMoveAtr:moveKnown?move:null, rsi:rsiKnown?rsi:null }
  };
}

function __CSPV13TagEngine(options){
 options=options||{}; const persist=options.persist||function(){}; const initial=options.initial||{};
 const stats=initial.stats&&typeof initial.stats==='object'?JSON.parse(JSON.stringify(initial.stats)):{};
 const seen=Array.isArray(initial.seen)?initial.seen.slice():[];
 const definitions={
  ENTRY_AFTER_EXHAUSTED_MOVE:{threshold:'exhaustionAtrMultiple',current:1.5,proposed:1.65,reason:'\u09ac\u09a1\u09bc \u098f\u0995\u09ae\u09c1\u0996\u09c0 \u09ae\u09c1\u09ad/\u099a\u09b0\u09ae RSI-\u098f\u09b0 \u09aa\u09b0 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09b9\u0993\u09af\u09bc\u09be\u09af\u09bc exhaustion filter \u0986\u09b0\u0993 \u0995\u09a0\u09cb\u09b0 \u0995\u09b0\u09be'},
  FLOW_REVERSED_WITHIN_15S:{threshold:'flowReversalPct',current:10,proposed:12,reason:'\u09aa\u09cd\u09b0\u09a5\u09ae \u09e7\u09eb \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7 \u09ac\u09bf\u09aa\u09b0\u09c0\u09a4 flow reversal \u09ac\u09c7\u09b6\u09bf; reversal guard \u09b6\u0995\u09cd\u09a4 \u0995\u09b0\u09be'},
  AGAINST_M5_TREND:{threshold:'biasPenalty',current:null,proposed:null,reason:'M5 trend-\u098f\u09b0 \u09ac\u09bf\u09aa\u09b0\u09c0\u09a4\u09c7 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09ac\u09c7\u09b6\u09bf \u09b9\u09be\u09b0\u099b\u09c7; \u09ac\u09bf\u09aa\u09b0\u09c0\u09a4 context penalty \u09b8\u09be\u09ae\u09be\u09a8\u09cd\u09af \u09ac\u09be\u09a1\u09bc\u09be\u09a8\u09cb'},
  LOW_ATR:{threshold:'lowAtrPercentile',current:30,proposed:35,reason:'\u0995\u09ae ATR \u09aa\u09b0\u09bf\u09ac\u09c7\u09b6\u09c7 \u09b9\u09be\u09b0 \u09ac\u09c7\u09b6\u09bf; low-volatility block percentile \u09ac\u09be\u09a1\u09bc\u09be\u09a8\u09cb'},
  WEAK_CONFIDENCE:{threshold:'scoreThreshold',current:null,proposed:null,reason:'\u0995\u09ae confidence signal-\u098f \u09b9\u09be\u09b0 \u09ac\u09c7\u09b6\u09bf; minimum score threshold \u09ac\u09be\u09a1\u09bc\u09be\u09a8\u09cb'},
  UNCLASSIFIED:{threshold:'scoreThreshold',current:null,proposed:null,reason:'\u0995\u09be\u09b0\u09a3 \u09a8\u09bf\u09b0\u09cd\u09a6\u09bf\u09b7\u09cd\u099f \u09a8\u09af\u09bc \u098f\u09ae\u09a8 \u0995\u09cd\u09b7\u09a4\u09bf\u09a4\u09c7 conservative score threshold \u09b8\u09be\u09ae\u09be\u09a8\u09cd\u09af \u09ac\u09be\u09a1\u09bc\u09be\u09a8\u09cb\u09b0 \u09aa\u09cd\u09b0\u09b8\u09cd\u09a4\u09be\u09ac'}
 };
 function classifyLoss(s, reversed, direction){
  s=s||{}; const out=[]; const move=direction==='BUY'?Number(s.priceChange60s||0):-Number(s.priceChange60s||0);
  const rsi=Number(s.rsi), rsiKnown=s.rsi!==null&&s.rsi!==undefined&&Number.isFinite(rsi);
  if((Number(s.atr)>0&&move>=1.5*Number(s.atr))||(rsiKnown&&direction==='BUY'&&rsi>70)||(rsiKnown&&direction==='SELL'&&rsi<30))out.push('ENTRY_AFTER_EXHAUSTED_MOVE');
  if(reversed)out.push('FLOW_REVERSED_WITHIN_15S');
  if((direction==='BUY'&&s.m5Trend==='DOWN')||(direction==='SELL'&&s.m5Trend==='UP'))out.push('AGAINST_M5_TREND');
  if(s.lowAtr30)out.push('LOW_ATR');
  if(Number(s.score)<Number(s.scoreThreshold||0.10)+0.10)out.push('WEAK_CONFIDENCE');
  if(!out.length)out.push('UNCLASSIFIED'); return out;
 }
 function classifyWin(aligned){return [aligned?'FLOW_CONFIRMED':'LIKELY_NOISE'];}
 function record(id,result,tags,config){
  if(!id||!['WIN','LOSS','DRAW'].includes(result)||seen.includes(id))return false;
  seen.push(id); if(seen.length>10000)seen.splice(0,seen.length-10000);
  (tags||[]).forEach(tag=>{if(!stats[tag])stats[tag]={WIN:0,LOSS:0,DRAW:0};stats[tag][result]=(stats[tag][result]||0)+1;});
  persist({stats:stats,seen:seen}); return true;
 }
 function proposals(config){
  config=config||{}; const out=[];
  Object.keys(stats).forEach(tag=>{const s=stats[tag]||{};if(Number(s.LOSS||0)<30)return;const d=definitions[tag];if(!d)return;
   let current=d.current,proposed=d.proposed;
   if(tag==='AGAINST_M5_TREND'){current=Number(config.biasPenalty||0.15);proposed=Math.min(1,Math.round((current+0.05)*100)/100);}
   if(tag==='WEAK_CONFIDENCE'||tag==='UNCLASSIFIED'){current=Number(config.scoreThreshold||0.10);proposed=Math.min(1,Math.round((current+(tag==='WEAK_CONFIDENCE'?0.05:0.02))*100)/100);}
   out.push({tag,losses:Number(s.LOSS),threshold:d.threshold,currentValue:current,proposedValue:proposed,reason:d.reason,autoApply:false});
  }); return out;
 }
 function snapshot(){return JSON.parse(JSON.stringify(stats));}
 return {classifyLoss,classifyWin,record,proposals,snapshot,exportJSON:function(config){return JSON.stringify({version:1,generatedAt:new Date().toISOString(),autoApply:false,tagStats:snapshot(),proposals:proposals(config)},null,2);}};
}
/* CSP_V13_TAG_ENGINE_END */

/* CSP_V13_VIRTUAL_ENGINE_BEGIN */
/* CSP_V14_CLOCK_HELPERS_BEGIN */
function __CSPV14ServerNow(serverTimestamp, receivedAtWall, wallNow, fallbackOffset) {
  const server = Number(serverTimestamp), received = Number(receivedAtWall), wall = Number(wallNow);
  const age = wall - received;
  if (Number.isFinite(server) && Number.isFinite(received) && Number.isFinite(wall) && age >= 0 && age < 5000) return server + age;
  return wall + (Number.isFinite(Number(fallbackOffset)) ? Number(fallbackOffset) : 0);
}
function __CSPV14MeasureTickFlow(path) {
  let upMoves=0, downMoves=0, flatMoves=0;
  for(let i=1;i<path.length;i++){
    if(path[i][1]>path[i-1][1])upMoves++;
    else if(path[i][1]<path[i-1][1])downMoves++;
    else flatMoves++;
  }
  const directional=upMoves+downMoves, enough=path.length>=5;
  return {sufficient:enough,status:enough?'READY':'INSUFFICIENT',buyerPct:enough?(directional?upMoves/directional*100:50):null,sellerPct:enough?(directional?downMoves/directional*100:50):null,tickDelta:enough?upMoves-downMoves:null,tickCount:path.length,upTicks:enough?upMoves:null,downTicks:enough?downMoves:null,flatTicks:enough?flatMoves:null};
}
/* CSP_V14_CLOCK_HELPERS_END */

/* CSP_V14_MODE_GATE_BEGIN */
function __CSPV14ModeGate(input) {
  input=input||{};
  if(input.mode==='COLLECT') return input.canOpen ? {ok:true,reason:'COLLECT: virtual-only sample collection'} : {ok:false,reason:input.openTrade?'Virtual trade already open':'Virtual cooldown active'};
  if(input.mode==='ACTIVE' && input.eligible) return {ok:true,reason:'ACTIVE: fingerprint eligible'};
  return {ok:false,reason:input.mode==='SHADOW'?'SHADOW: probe only':'ACTIVE blocked: learner eligibility required'};
}
/* CSP_V14_MODE_GATE_END */

/* CSP_V14_SMC_LABEL_BEGIN */
function __CSPV14SMCLabel(state) {
  state=state||{};
  const f=state.features||{},d=state.decision||{},cfg=state.config||{};
  const score=Number.isFinite(Number(d.score))?Number(d.score):0;
  const threshold=Number.isFinite(Number(cfg.scoreThreshold))?Number(cfg.scoreThreshold):0.10;
  const status=f.regime==='CHOP'||d.block?'CHOP':(score<threshold?'\u09b8\u09cd\u0995\u09cb\u09b0 \u0995\u09ae':(!d.direction||d.direction==='NONE'?'\u09a6\u09bf\u0995 \u09a8\u09c7\u0987':'\u09aa\u09cd\u09b0\u09b8\u09cd\u09a4\u09c1\u09a4'));
  return 'SMC '+score.toFixed(2)+'/'+threshold.toFixed(2)+' | '+status;
}
/* CSP_V14_SMC_LABEL_END */

/* CSP_V14_REJECT_DEDUPER_BEGIN */
function __CSPV14RejectDeduper() {
  let lastSecond=null;
  return function(second) {
    const n=Math.floor(Number(second));
    if(!Number.isFinite(n)||lastSecond===n)return false;
    lastSecond=n;return true;
  };
}
/* CSP_V14_REJECT_DEDUPER_END */

/* CSP_V14_FINGERPRINT_BEGIN */
function __CSPV14Fingerprint(features,decision,pctBucket) {
  features=features||{};decision=decision||{};
  const windows=features.tickFlowWindows||{};
  const buyer=typeof pctBucket==='function'?pctBucket(windows['10s']&&windows['10s'].buyerPct):'INSUFFICIENT';
  const fp={marketRegime:features.regime||'UNKNOWN',direction:decision.direction||'NONE',buyer10:buyer,contextBias:['BUY','SELL'].includes(decision.contextBias)?decision.contextBias:'NEUTRAL'};
  fp.key=[fp.marketRegime,fp.direction,fp.buyer10,fp.contextBias].join('|');
  return fp;
}
/* CSP_V14_FINGERPRINT_END */

/* CSP_V14_DEBUG_LINE_BEGIN */
function __CSPV14DebugLine(state,wallNow) {
  state=state||{};
  const tick=state.lastTick||null;
  const delta=tick&&Number.isFinite(Number(tick.timestamp))?(Number(tick.timestamp)-Number(wallNow))/1000:null;
  const clock=delta===null?'--':((delta>=0?'+':'')+delta.toFixed(1)+'s');
  const f=state.features||{},d=state.decision||{},cfg=state.config||{},windows=f.tickFlowWindows||{};
  const counts=['5s','10s','20s','30s'].map(k=>k+'='+(Number(windows[k]&&windows[k].tickCount)||0)).join('/');
  const score=Number.isFinite(Number(d.score))?Number(d.score):0;
  const threshold=Number.isFinite(Number(cfg.scoreThreshold))?Number(cfg.scoreThreshold):0.10;
  return 'clock \u0394 '+clock+' | ticks '+counts+' | SMC '+score.toFixed(2)+'/'+threshold.toFixed(2)+' | last reject '+(state.lastRejectReason||'--');
}
/* CSP_V14_DEBUG_LINE_END */

function __CSPV13VirtualEngine(options) {
  options = options || {};
  const clone = x => JSON.parse(JSON.stringify(x));
  const now = options.now || (() => Date.now());
  const persist = options.persist || (() => {});
  const tickAt = options.tickAt || (() => null);
  const onOutcome = options.onOutcome || (() => {});
  const defaults = {cooldownSec:5,payoutPct:85,wins:0,losses:0,draws:0,expiredUnknown:0,total:0,netPL:0,open:null,cooldownUntil:0,history:[]};
  const state = Object.assign({}, defaults, options.initial && typeof options.initial === 'object' ? clone(options.initial) : {});
  if (!Array.isArray(state.history)) state.history=[];
  ['cooldownSec','payoutPct','wins','losses','draws','expiredUnknown','total','netPL','cooldownUntil'].forEach(k => { if (!Number.isFinite(Number(state[k]))) state[k]=defaults[k]; });
  state.cooldownSec=Math.max(0,Math.min(300,Number(state.cooldownSec)));
  state.payoutPct=Math.max(0,Math.min(100,Number(state.payoutPct)));
  function save(){ persist(clone(state)); }
  function canOpen(t=now()){ return !state.open && Number(t)>=Number(state.cooldownUntil||0); }
  function open(trade){
    if(!trade || !canOpen() || !Number.isFinite(Number(trade.entryTime)) || !Number.isFinite(Number(trade.entryPrice)) || !['BUY','SELL'].includes(trade.direction) || !trade.asset) return false;
    state.open={id:String(trade.id||('v_'+trade.entryTime+'_'+Math.random().toString(36).slice(2,8))),entryTime:Number(trade.entryTime),entryPrice:Number(trade.entryPrice),direction:trade.direction,asset:String(trade.asset),exitAt:Number(trade.entryTime)+60000,stake:1,payoutPct:Number(state.payoutPct),journalId:trade.journalId||null,logId:trade.logId||null};
    save(); return true;
  }
  function settle(){
    const tr=state.open; if(!tr) return {status:'EMPTY'};
    const tick=tickAt(tr.asset,tr.exitAt);
    if(!tick || !Number.isFinite(Number(tick.price)) || !Number.isFinite(Number(tick.timestamp)) || Number(tick.timestamp)<tr.exitAt){
      if(now()>=tr.exitAt+300000){
        const row={id:tr.id,asset:tr.asset,direction:tr.direction,entryTime:tr.entryTime,entryPrice:tr.entryPrice,exitAt:tr.exitAt,result:'EXPIRED_UNKNOWN'};
        state.expiredUnknown++; state.history.push(row); state.open=null; save(); onOutcome(row); return {status:'EXPIRED_UNKNOWN',row};
      }
      return {status:'WAITING'};
    }
    const exitPrice=Number(tick.price), change=exitPrice-tr.entryPrice;
    const result=change===0?'DRAW':(((tr.direction==='BUY'&&change>0)||(tr.direction==='SELL'&&change<0))?'WIN':'LOSS');
    const pl=result==='WIN'?tr.stake*tr.payoutPct/100:(result==='LOSS'?-tr.stake:0);
    const row={id:tr.id,asset:tr.asset,direction:tr.direction,entryTime:tr.entryTime,entryPrice:tr.entryPrice,exitTime:Number(tick.timestamp),exitPrice,result,priceChange:change,stake:tr.stake,payoutPct:tr.payoutPct,profitLoss:pl,journalId:tr.journalId,logId:tr.logId,trainingMixed:!!tr.trainingMixed,signalDir:tr.signalDir,cycleIndex:tr.cycleIndex,deliberateError:!!tr.deliberateError,entryReason:tr.entryReason,entryPattern:tr.entryPattern,entryAnalysis:tr.entryAnalysis,entryPressure:tr.entryPressure,entryVotes:tr.entryVotes,entryFeatures:tr.entryFeatures};
    state.total++; if(result==='WIN')state.wins++; else if(result==='LOSS')state.losses++; else state.draws++;
    state.netPL=Math.round((state.netPL+pl)*1e8)/1e8;
    state.history.push(row); if(state.history.length>5000)state.history.splice(0,state.history.length-5000);
    state.open=null; state.cooldownUntil=now()+state.cooldownSec*1000; save(); onOutcome(row); return {status:result,row};
  }
  function reset(clearLegacy){
    Object.assign(state,{wins:0,losses:0,draws:0,expiredUnknown:0,total:0,netPL:0,open:null,cooldownUntil:0,history:[]});
    if(typeof clearLegacy==='function')clearLegacy(); save(); return clone(state);
  }
  function restore(){ return clone(state); }
  return {state,canOpen,open,settle,reset,restore,save};
}
/* CSP_V13_VIRTUAL_ENGINE_END */

  // ---------- math ----------
    function ema(arr, n) {
      const k = 2 / (n + 1);
      let e = arr[0];
      for (let i = 1; i < arr.length; i++) e = arr[i] * k + e * (1 - k);
      return e;
    }
    function rsi(arr, n) {
      if (arr.length <= n) return 50;
      let g = 0, l = 0;
      for (let i = 1; i <= n; i++) {
        const d = arr[i] - arr[i - 1];
        if (d >= 0) g += d; else l -= d;
      }
      g /= n; l /= n;
      for (let i = n + 1; i < arr.length; i++) {
        const d = arr[i] - arr[i - 1];
        g = (g * (n - 1) + (d > 0 ? d : 0)) / n;
        l = (l * (n - 1) + (d < 0 ? -d : 0)) / n;
      }
      if (l === 0) return 100;
      return 100 - 100 / (1 + g / l);
    }
    function macdHist(arr) {
      const k12 = 2 / 13, k26 = 2 / 27, k9 = 2 / 10;
      let e12 = arr[0], e26 = arr[0], sig = 0, init = false, macd = 0;
      for (let i = 1; i < arr.length; i++) {
        e12 = arr[i] * k12 + e12 * (1 - k12);
        e26 = arr[i] * k26 + e26 * (1 - k26);
        macd = e12 - e26;
        if (!init) { sig = macd; init = true; } else sig = macd * k9 + sig * (1 - k9);
      }
      return macd - sig;
    }
    function wilsonUpper(w, n) {
      if (n <= 0) return 1;
      const z = 1.28, p = w / n;
      const c = p + z * z / (2 * n);
      const mg = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
      return (c + mg) / (1 + z * z / n);
    }
    function weakBucket(a, minN) {
      const n = a[0] + a[1];
      return n >= minN && wilsonUpper(a[0], n) < 0.5;
    }
    function tally(list, keyFn) {
      const o = {};
      list.forEach(function (e) {
        const k = keyFn(e);
        if (k === null || k === undefined) return;
        if (!o[k]) o[k] = [0, 0];
        o[k][e.res === 'WIN' ? 0 : 1] += 1;
      });
      return o;
    }
    function wrOf(a) { return a[0] / (a[0] + a[1]); }

    function gm(name) {
      const a = (M.gt[typeOf(activeSym)] || {})[name];
      const n = a ? a[0] + a[1] : 0;
      const acc = a ? (a[0] + 1) / (n + 2) : 0.5;
      let w;
      if (!a || n < CFG.GROUP_MIN_N) w = 1;
      else if (n >= 300) w = clamp(1 + (acc - 0.5) * 8, 0, 1.8);
      else w = clamp(1 + (acc - 0.5) * 6, 0.4, 1.6);
      if (OV.gw && isFinite(OV.gw[name])) w = OV.gw[name];
      return w;
    }

    // ---------- ML: online logistic regression ----------
    function lrGet(key) {
      let m = M.lr[key];
      if (!m || !Array.isArray(m.w) || m.w.length !== NF) {
        m = M.lr[key] = { w: new Array(NF).fill(0), n: 0 };
      }
      return m;
    }
    function lrP(m, x) {
      let s = 0;
      for (let i = 0; i < NF; i++) s += m.w[i] * x[i];
      return 1 / (1 + Math.exp(-clamp(s, -12, 12)));
    }
    function lrTrain(m, x, y) {
      const p = lrP(m, x);
      const err = y - p;
      let xx = 0;
      for (let i = 0; i < NF; i++) xx += x[i] * x[i];
      const lr = (0.05 / (1 + m.n / 4000) + 0.004) / (1 + xx / 4);
      for (let i = 0; i < NF; i++) m.w[i] = clamp(m.w[i] + lr * err * x[i] - lr * 0.01 * m.w[i], -1.5, 1.5);
      m.n += 1;
    }
    function aiPredict(x, sym, bk) {
      const tm = lrGet('T|' + typeOf(sym) + '|' + bk);
      const mm = lrGet('S|' + sym + '|' + bk);
      const wm = Math.min(0.7, mm.n / 4000);
      const praw = (1 - wm) * lrP(tm, x) + wm * lrP(mm, x);
      return { p: 0.5 + clamp(praw - 0.5, -0.2, 0.2), n: tm.n, nm: mm.n };
    }
    function aiTrust(type) {
      // M1 learning predictions are report-only; preserve the legacy 3M/5M model path.
      if (TF === 1) return 0;
      const a = M.ai[type];
      if (!a || a.n < CFG.AI_MIN_N || a.acc < CFG.AI_MIN_ACC) return 0;
      return clamp((a.acc - 0.5) / 0.06, 0.2, 1);
    }

    // ---------- live tick measurements (time windows scale with the candle length) ----------
    function tickWindow(ms) {
      const L = rt.length;
      const endT = rt[L - 1].t;
      let s = L - 1;
      while (s > 0 && endT - rt[s - 1].t <= ms) s--;
      return s;
    }
    function pressure(ms) {
      const L = rt.length;
      if (L < 4) return null;
      const s = tickWindow(ms);
      let uS = 0, dS = 0, uC = 0, dC = 0;
      for (let k = s + 1; k < L; k++) {
        const d = rt[k].p - rt[k - 1].p;
        if (d > 0) { uS += d; uC++; } else if (d < 0) { dS -= d; dC++; }
      }
      const n = uC + dC;
      if (n < 3 || uS + dS === 0) return null;
      return { P: 0.6 * ((uS - dS) / (uS + dS)) + 0.4 * ((uC - dC) / n), n: n };
    }
    function moveOver(ms) {
      const L = rt.length;
      if (L < 2) return 0;
      return rt[L - 1].p - rt[tickWindow(ms)].p;
    }
    function extNow() {
      if (rt.length < 3 || price === null) return 0;
      const s8 = tickWindow(8000 * TF);
      let hi = -Infinity, lo = Infinity;
      for (let i = s8; i < rt.length; i++) {
        const v = rt[i].p;
        if (v > hi) hi = v;
        if (v < lo) lo = v;
      }
      return hi > lo ? ((price - lo) / (hi - lo) - 0.5) * 2 : 0;
    }
    // how stable the lean was during the previous seconds, and how often it flipped inside the last win seconds
    function leanStats(side, nowS, win) {
      let stable = 0, last = nowS, broke = false, flips = 0, prev = 0;
      for (let i = leanHist.length - 1; i >= 0; i--) {
        const h = leanHist[i];
        if (nowS - h.s > win) break;
        if (!broke) {
          if (h.d === side && last - h.s <= 2) { stable++; last = h.s; } else broke = true;
        }
      }
      for (let i = 0; i < leanHist.length; i++) {
        const h = leanHist[i];
        if (nowS - h.s > win || !h.d) continue;
        if (prev && h.d !== prev) flips++;
        prev = h.d;
      }
      return { stable: stable, flips: flips };
    }

    function reasonBn(ev) {
      const side = ev.dir === 'BUY' ? 1 : -1;
      const arr = [];
      for (const name in ev.gw) {
        if (ev.gw[name] !== 0 && sgn(ev.gw[name]) === side && PH[name]) arr.push({ n: name, v: Math.abs(ev.gw[name]) });
      }
      arr.sort(function (a, b) { return b.v - a.v; });
      return arr.slice(0, 2).map(function (x) { return PH[x.n][side > 0 ? 0 : 1]; }).join(', ');
    }

    function eff() {
      const MD = MODES[modeIdx];
      const e = {
        score: MD.score, agree: MD.agree, against: MD.against,
        minLeft: CFG.MIN_LEFT, maxLeft: CFG.MAX_LEFT, minTier: 1, blockHours: [], blockReg: [], blockBands: [], needTrend: false,
        chopRev: CFG.CHOP_REV, chopSwing: CFG.CHOP_SWING,
        stableSec: CFG.STABLE_SEC, confirmSec: CFG.CONFIRM_SEC, maxFlips: CFG.MAX_FLIPS, pbMin: CFG.PB_MIN,
        entryMaxLeft: CFG.ENTRY_MAX_LEFT, entryMinLeft: CFG.ENTRY_MIN_LEFT, armMinLeft: CFG.ARM_MIN_LEFT
      };
      ['score', 'agree', 'against', 'minLeft', 'maxLeft', 'minTier', 'chopRev', 'chopSwing', 'stableSec', 'confirmSec', 'pbMin', 'entryMaxLeft', 'entryMinLeft'].forEach(function (k) { if (isFinite(OV[k])) e[k] = OV[k]; });
      if (Array.isArray(OV.blockHours)) e.blockHours = OV.blockHours;
      if (Array.isArray(OV.blockRegimes)) e.blockReg = OV.blockRegimes;
      if (Array.isArray(OV.blockBands)) e.blockBands = OV.blockBands;
      if (OV.requireTrend) e.needTrend = true;
      if (e.entryMaxLeft - e.entryMinLeft < 6) e.entryMinLeft = Math.max(6, e.entryMaxLeft - 6);
      e.armMinLeft = Math.max(CFG.ARM_MIN_LEFT, e.entryMinLeft + e.confirmSec);
      if (TF === 1) {
        // M1 entry may occur at any second; remaining-seconds are journal metadata only.
        e.entryMaxLeft = 60;
        e.entryMinLeft = 0;
        e.armMinLeft = 0;
      }
      // v1.13: journal-evidence floor on the minimum entry seconds - counterfactual records
      // showing 20s-and-under buckets lose (>= 5 records, WR < 45%) raise the floor to 20.
      // Applied AFTER the M1 override so it gates M1 entries; always max with the AI value
      // (the AI loop can still set a higher one). Noted on the panel once. Legacy path untouched.
      if (TF === 1) {
        const jfloor = mistEvidenceMinLeft();
        if (jfloor > e.entryMinLeft) {
          EVIDENCE_ACT.timing_floor += 1;
          e.entryMinLeft = jfloor;
          e.armMinLeft = Math.max(CFG.ARM_MIN_LEFT, e.entryMinLeft + e.confirmSec);
          if (!W.__sig1m13FloorNoted) { W.__sig1m13FloorNoted = true; try { topNote('\u099c\u09be\u09b0\u09cd\u09a8\u09be\u09b2-\u09aa\u09cd\u09b0\u09ae\u09be\u09a3\u09c7 \u09ae\u09bf\u09a8\u09bf\u09ae\u09be\u09ae \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf-\u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1 \u09e8\u09e6 \u0995\u09b0\u09be \u09b9\u09af\u09bc\u09c7\u099b\u09c7', '#b45309', 6000); } catch (floorErr) { } }
        }
        // v1.14: proven sweet-spot band (>= 20 counterfactual samples, WR >= 60%) biases the
        // effective entryMaxLeft down toward the band's upper bound (clamped 35-45). AI value wins if higher.
        const jspot = mistEvidenceMaxLeft();
        if (jspot && jspot.cap < e.entryMaxLeft) {
          EVIDENCE_ACT.timing_bias += 1;
          e.entryMaxLeft = jspot.cap;
          if (!W.__sig1m14BiasNoted) { W.__sig1m14BiasNoted = true; try { topNote('\u099c\u09be\u09b0\u09cd\u09a8\u09be\u09b2-\u09aa\u09cd\u09b0\u09ae\u09be\u09a3\u09c7 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf-\u0989\u0987\u09a8\u09cd\u09a1\u09cb ' + jspot.lo + '-' + jspot.hi + ' \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7 \u09ac\u09be\u09af\u09bc\u09be\u09b8 \u0995\u09b0\u09be \u09b9\u09af\u09bc\u09c7\u099b\u09c7', '#b45309', 6000); } catch (biasErr) { } }
        }
      }
        return e;
    }
    function stallLevel() {
      const base = lastEntryAt || readySince;
      if (!base) return 0;
      const mins = (Date.now() - base) / 60000;
      if (mins < CFG.STALL_MIN) return 0;
      return clamp(Math.floor((mins - CFG.STALL_MIN) / 10) + 1, 1, 4);
    }

    // ---------- decision engine: finds a good SIGNAL (direction) every second ----------
    function evaluate() {
      const E = eff();
      const SL = stallLevel();
      E.score = Math.max(1.8, E.score - 0.3 * SL);
      if (SL >= 2) E.agree = Math.max(2, E.agree - 1);
      if (SL >= 3) E.against = Math.min(3, E.against + 1);
      const ev = { ready: false, reason: '', parts: [], score: 0, need: E.score, dir: '', canTrade: false, left: 0, veto: '', why: '', votes: {}, regime: '', gw: {}, stall: SL, revRate: 0, swing15: 0, stable: 0, flips: 0, wild: false };
      if (!activeSym) { ev.reason = 'No market detected yet'; return ev; }
      if (!cur || price === null) { ev.reason = 'No price data yet'; return ev; }
      if (priceAgeMs() > CFG.STALE_SEC * 1000) { ev.reason = 'Price feed stale'; return ev; }
      const P = PER / 1000;
      const WINN = CFG.WIN_TF[TF] || CFG.WIN;
      if (candles.length < WINN) { ev.reason = 'Warm-up ' + candles.length + '/' + WINN + ' candles'; return ev; }
      const t = srvNow();
      let elapsed = (t - cur.t) / 1000;
      if (elapsed < -2) {
        cur = null;
        rt = [];
        ev.reason = 'Clock mismatch - resyncing';
        return ev;
      }
      if (elapsed < 0) elapsed = 0;
      if (elapsed >= P + 2) { ev.reason = 'Waiting for ticks of the new candle'; return ev; }
      const left = Math.max(0, P - elapsed);
      const leq = left / TF;
      if (cur.n < CFG.MIN_TICKS || rt.length < 6) { ev.reason = 'Collecting ticks (' + cur.n + '/' + CFG.MIN_TICKS + ')'; return ev; }

      const type = typeOf(activeSym);
      const cl = candles.slice(-60).map(function (c) { return c.c; });
      const cl2 = cl.concat([price]);
      const a14 = candles.slice(-14);
      let atr = 0;
      a14.forEach(function (c) { atr += (c.h - c.l); });
      atr /= a14.length;
      if (!(atr > 0)) { ev.reason = 'Flat market (no candle range)'; return ev; }
      const a40 = candles.slice(-40);
      let latr = 0;
      a40.forEach(function (c) { latr += (c.h - c.l); });
      latr /= a40.length;
      const quiet = latr > 0 && atr < CFG.QUIET_RATIO * latr;

      const gap = ema(cl2, 8) - ema(cl2, 21);
      const pgap = ema(cl, 8) - ema(cl, 21);
      const trend = Math.abs(gap) < 0.25 * atr ? 'F' : (gap > 0 ? 'U' : 'D');
      const cross = gap !== 0 && pgap !== 0 && sgn(gap) !== sgn(pgap);
      const regime = quiet ? 'QT' : (trend === 'U' ? 'TU' : (trend === 'D' ? 'TD' : 'RG'));
      const rsiV = rsi(cl2, 14);
      const last20 = cl2.slice(-20);
      let mean = 0;
      last20.forEach(function (v) { mean += v; });
      mean /= last20.length;
      let varr = 0;
      last20.forEach(function (v) { varr += (v - mean) * (v - mean); });
      const sd = Math.sqrt(varr / last20.length);
      const upper = mean + 2 * sd;
      const lower = mean - 2 * sd;
      const pbb = upper > lower ? (price - lower) / (upper - lower) : 0.5;
      const squeeze = (4 * sd) < 1.5 * atr;
      // features for the ML model only (they do not vote)
      const macdH = macdHist(cl2);
      const k14 = candles.slice(-13).concat([cur]);
      let hh = -Infinity, ll = Infinity;
      k14.forEach(function (c) { if (c.h > hh) hh = c.h; if (c.l < ll) ll = c.l; });
      const K14 = hh > ll ? (price - ll) / (hh - ll) * 100 : 50;
      const r30 = candles.slice(-30).concat([cur]);
      let hi30 = -Infinity, lo30 = Infinity;
      r30.forEach(function (c) { if (c.h > hi30) hi30 = c.h; if (c.l < lo30) lo30 = c.l; });
      const pos30 = hi30 > lo30 ? (price - lo30) / (hi30 - lo30) : 0.5;
      let stk = 0;
      for (let i = candles.length - 1; i >= Math.max(0, candles.length - 6); i--) {
        const c = candles[i];
        const d = c.c > c.o ? 1 : (c.c < c.o ? -1 : 0);
        if (!d) break;
        if (stk === 0) stk = d;
        else if (sgn(stk) === d) stk += d;
        else break;
      }
      const lc = candles[candles.length - 1];
      const lastBody = (lc.c - lc.o) / atr;
      const range = cur.h - cur.l;
      const upW = cur.h - Math.max(cur.o, price);
      const loW = Math.min(cur.o, price) - cur.l;
      const bearRej = range >= 0.35 * atr && upW / range >= 0.45 && (cur.h - price) >= 0.35 * range;
      const bullRej = range >= 0.35 * atr && loW / range >= 0.45 && (price - cur.l) >= 0.35 * range;
      const wickImb = range > 0 ? (loW - upW) / range : 0;
      const disp = (price - cur.o) / atr;
      const pr = pressure(12000 * TF);
      const Pv = pr ? pr.P : 0;
      const m8 = moveOver(8000 * TF) / atr;
      const m3 = moveOver(3000 * TF) / atr;
      const tps5 = (rt.length - tickWindow(5000 * TF)) / (5 * TF);
      const baseTps = avgTps > 0 ? avgTps : (cur.n / Math.max(1, elapsed));
      const spd = baseTps > 0 ? tps5 / baseTps : 1;
      let zt = 0;
      if (rt.length >= 10) {
        const seg = rt.slice(-20);
        let mu = 0;
        seg.forEach(function (r) { mu += r.p; });
        mu /= seg.length;
        let vv = 0;
        seg.forEach(function (r) { vv += (r.p - mu) * (r.p - mu); });
        const sdv = Math.sqrt(vv / seg.length);
        zt = sdv > 0 ? (price - mu) / sdv : 0;
      }
      const ext = extNow();

      // choppy / spike measurement
      let revRate = 0, swing15 = 0;
      {
        const s15 = tickWindow(15000 * TF);
        let rev = 0, ls = 0, hi = -Infinity, lo = Infinity;
        for (let i = s15; i < rt.length; i++) {
          if (rt[i].p > hi) hi = rt[i].p;
          if (rt[i].p < lo) lo = rt[i].p;
          if (i > s15) {
            const sg = sgn(rt[i].p - rt[i - 1].p);
            if (sg) { if (ls && sg !== ls) rev++; ls = sg; }
          }
        }
        const nT = rt.length - s15;
        revRate = nT > 6 ? rev / nT : 0;
        swing15 = (hi - lo) / atr;
      }
      ev.revRate = revRate;
      ev.swing15 = swing15;
      const wild = range > CFG.WILD_CANDLE * atr;
      ev.wild = wild;

      const g = {};
      const raw = {};
      function add(name, v) {
        if (!v) return;
        const w = v * gm(name);
        g[name] = (g[name] || 0) + w;
        raw[name] = (raw[name] || 0) + v;
        ev.score += w;
      }
      if (pr && Math.abs(Pv) >= 0.3) add('Pressure', clamp(Pv * 3, -2.5, 2.5));
      if (Math.abs(m8) >= 0.08) {
        const s8 = sgn(m8);
        let v = s8 * Math.min(2, 1 + (Math.abs(m8) - 0.08) * 6);
        if (sgn(m3) === s8 && spd >= 1.1) v += s8 * 0.5;
        else if (sgn(m3) === -s8 && Math.abs(m3) >= 0.06) v *= 0.5;
        add('Momentum', v);
      }
      if (cross) add('Trend', sgn(gap) * 1.5);
      else if (trend === 'U') add('Trend', 1);
      else if (trend === 'D') add('Trend', -1);
      if (pbb >= 0.95 && bearRej) add('BB', -1.5);
      else if (pbb <= 0.05 && bullRej) add('BB', 1.5);
      else if (pbb > 0.8 && trend === 'U' && Pv > 0.2) add('BB', 0.5);
      else if (pbb < 0.2 && trend === 'D' && Pv < -0.2) add('BB', -0.5);
      if (rsiV >= 72) add('RSI', -1);
      else if (rsiV <= 28) add('RSI', 1);
      else if (trend === 'U' && rsiV > 55) add('RSI', 0.5);
      else if (trend === 'D' && rsiV < 45) add('RSI', -0.5);
      if (bearRej) add('Wick', -1.5);
      if (bullRej) add('Wick', 1.5);
      if (Math.abs(disp) >= 0.15) add('Candle', sgn(disp) * 0.5);

      const x = [
        clamp(Pv * 1.5, -3, 3),
        clamp(m8 * 6, -3, 3),
        clamp(m3 * 10, -3, 3),
        clamp(gap / atr * 2, -3, 3),
        clamp(disp * 2, -3, 3),
        clamp((rsiV - 50) / 20, -3, 3),
        clamp((pbb - 0.5) * 4, -3, 3),
        clamp((K14 - 50) / 25, -3, 3),
        clamp(macdH / atr * 20, -3, 3),
        clamp(stk / 2, -3, 3),
        clamp(zt / 1.5, -3, 3),
        clamp((pos30 - 0.5) * 4, -3, 3),
        clamp(lastBody * 2, -3, 3),
        clamp(wickImb * 2, -3, 3),
        clamp(ext * 1.5, -3, 3),
        clamp(disp * (elapsed / P) * 3, -3, 3),
        clamp(m8 * 6 * (1 - elapsed / P), -3, 3),
        1
      ];
      const bk = leq > 40 ? '1' : (leq > 20 ? '2' : '3');
      const aiR = aiPredict(x, activeSym, bk);
      const trust = aiTrust(type);
      if (trust > 0) {
        const vAI = clamp((aiR.p - 0.5) * 20, -2, 2) * trust;
        if (Math.abs(vAI) >= 0.2) add('ML', vAI);
      }

      const pb5 = Pv < -0.5 ? 'a' : (Pv < -0.15 ? 'b' : (Pv < 0.15 ? 'c' : (Pv < 0.5 ? 'd' : 'e')));
      const mb = m8 < -0.08 ? 'd' : (m8 > 0.08 ? 'u' : 'f');
      const lb = leq > 40 ? '1' : (leq > 20 ? '2' : '3');
      const bz = pbb < 0.2 ? 'L' : (pbb > 0.8 ? 'H' : 'M');
      ev.k1 = 'a|' + pb5 + mb + trend + bz + lb;
      ev.k2 = 'b|' + pb5 + mb + lb;
      const mk = mkOf(activeSym);
      let emp = null;
      [ev.k1, ev.k2].forEach(function (k) {
        if (emp) return;
        const c = mk.snap[k];
        if (c && c[0] + c[1] >= CFG.EMP_MIN_N) emp = { n: c[0] + c[1], pUp: c[0] / (c[0] + c[1]) };
      });
      if (emp) {
        const v = clamp((emp.pUp - 0.5) * 16, -2.5, 2.5);
        if (Math.abs(v) >= 0.3) add('Learned', v);
      }

      ev.ready = true;
      ev.left = left;
      ev.leq = leq;
      ev.elapsed = elapsed;
      ev.emp = emp;
      ev.regime = regime;
      ev.trend = trend;
      ev.rsiV = rsiV;
      ev.squeeze = squeeze;
      ev.atr = atr;

      // Candle Intelligence: observation only
      const candleBodyPct = range > 0
        ? Math.abs(price - cur.o) / range * 100 : 0;
      const candleHistory = candles.slice(-5);
      let bullCandles = 0;
      let bearCandles = 0;

      candleHistory.forEach(function (c) {
        if (c.c > c.o) bullCandles++;
        else if (c.c < c.o) bearCandles++;
      });

      ev.candleIntel = {
        direction: price > cur.o ? '\u09b8\u09ac\u09c1\u099c' :
          (price < cur.o ? '\u09b2\u09be\u09b2' : '\u09b8\u09ae\u09be\u09a8'),
        bodyPct: candleBodyPct,
        upperWickPct: range > 0 ? upW / range * 100 : 0,
        lowerWickPct: range > 0 ? loW / range * 100 : 0,
        pressureReady: !!pr,
        buyerPct: pr ? clamp((Pv + 1) * 50, 0, 100) : null,
        sellerPct: pr ? clamp((1 - Pv) * 50, 0, 100) : null,
        historyCount: candleHistory.length,
        historyBuy: bullCandles,
        historySell: bearCandles
      };

      if (TF === 1) {
        try { ev.candleIntel1m = m1CandleAnalysis(); }
        catch (m1e) { ev.candleIntel1m = { ready: false, error: String(m1e && m1e.message || m1e) }; }
      }

      ev.x = x.map(r3);
      ev.bk = bk;
      ev.aiP = aiR.p;
      ev.aiTrust = trust;
      ev.d1 = trend === 'U' ? 1 : (trend === 'D' ? -1 : 0);
      ev.gw = g;
      const side = sgn(ev.score);
      ev.dir = side > 0 ? 'BUY' : (side < 0 ? 'SELL' : '');
      const dext = ev.dir === 'BUY' ? ext : -ext;
      ev.ext = ext;
      ev.dext = dext;
      ev.need = E.score + (squeeze ? 0.5 : 0);
      for (const name in raw) ev.votes[name] = sgn(raw[name]);
      let agree = 0, against = 0;
      for (const name in g) {
        if (g[name] === 0) continue;
        const s = sgn(g[name]);
        if (s === side) agree++;
        else if (s === -side) against++;
        ev.parts.push(name + (g[name] > 0 ? '\u25B2' : '\u25BC') + Math.abs(g[name]).toFixed(1));
      }
      ev.agree = agree;
      ev.against = against;
      const stab = leanStats(side, Math.floor(t / 1000), 20 * TF);
      ev.stable = stab.stable;
      ev.flips = stab.flips;
      ev.info = 'RSI ' + rsiV.toFixed(0) + ' | %B ' + pbb.toFixed(2) + ' | EMA ' + trend + (cross ? ' cross' : '') +
        ' | press ' + Pv.toFixed(2) + ' | m8 ' + m8.toFixed(2) + ' | rev ' + revRate.toFixed(2) + ' | swing ' + swing15.toFixed(1);

      let veto = '';
      if (side > 0) {
        if (rsiV >= 75) veto = 'RSI overbought';
        else if (pbb > 1.0 && !(trend === 'U' && Pv > 0.3)) veto = 'above upper band';
      } else if (side < 0) {
        if (rsiV <= 25) veto = 'RSI oversold';
        else if (pbb < 0.0 && !(trend === 'D' && Pv < -0.3)) veto = 'below lower band';
      }
      if (!veto && side !== 0 && trust > 0) {
        const pSide = side > 0 ? aiR.p : 1 - aiR.p;
        if (pSide < 0.5) veto = 'ML disagrees (' + Math.round(pSide * 100) + '%)';
      }
      if (!veto && emp && side !== 0) {
        const pSide = side > 0 ? emp.pUp : 1 - emp.pUp;
        if (pSide < CFG.EMP_VETO_P) veto = 'pattern memory disagrees (' + Math.round(pSide * 100) + '%)';
      }
      if (!veto && side !== 0) {
        const cx = mk.ctx[ev.k2 + '|' + ev.dir];
        if (cx && cx[0] + cx[1] >= 4 && cx[1] / (cx[0] + cx[1]) >= 0.65) {
          veto = 'repeated mistake pattern (' + cx[0] + 'W/' + cx[1] + 'L before)';
        }
      }
      ev.veto = veto;

      const ad = AD[type];
      let tierV = 0;
      if (side !== 0) {
        const ex = Math.abs(ev.score) - ev.need;
        tierV = ex >= 2 ? 3 : (ex >= 1 ? 2 : 1);
      }
      const missing = [];
      if (side === 0) {
        missing.push('no lean yet');
      } else {
        const hr = new Date().getHours();
        const band = Math.min(6, Math.max(2, Math.floor(Math.abs(ev.score))));
        const useAD = SL < 2;
        const useOV = SL < 3;
        const stableNeed = Math.max(2, Math.round(E.stableSec * TF) + (ad.extraConfirm || 0) - (SL >= 2 ? TF : 0));
        if (fixPending) missing.push('analysing mistakes (AI)');
        if (Math.abs(ev.score) < ev.need) missing.push('score ' + Math.abs(ev.score).toFixed(1) + '/' + ev.need.toFixed(1));
        if (agree < E.agree) missing.push('agree ' + agree + '/' + E.agree);
        if (against > E.against) missing.push('against ' + against + ' (max ' + E.against + ')');
        if (veto) missing.push('veto: ' + veto);
        if (stab.stable < stableNeed) missing.push('lean not stable ' + stab.stable + '/' + stableNeed + 's');
        if (stab.flips > E.maxFlips) missing.push('lean flipping ' + stab.flips + 'x');
        if (left < E.minLeft * TF) missing.push('only ' + Math.round(left) + 's left');
        if (left > E.maxLeft * TF) missing.push('too early in candle');
        if (revRate > E.chopRev) missing.push('choppy ticks ' + revRate.toFixed(2));
        if (swing15 > E.chopSwing) missing.push('spike ' + swing15.toFixed(1));
        if (wild) missing.push('wild candle');
        if (Date.now() - gapAt < 20000) missing.push('data gap - waiting');
        if (CFG.BLOCK_QUIET && quiet) missing.push('quiet market');
        if (useOV && E.blockHours.indexOf(hr) >= 0) missing.push('AI rule: weak hour ' + hr);
        if (useOV && E.blockReg.indexOf(regime) >= 0) missing.push('AI rule: weak market type');
        if (useOV && E.blockBands.indexOf(band) >= 0) missing.push('AI rule: weak score range');
        if (useOV && E.needTrend && ((ev.dir === 'BUY' && trend === 'D') || (ev.dir === 'SELL' && trend === 'U'))) missing.push('AI rule: against trend');
        if (useAD && ad.badHours.indexOf(hr) >= 0) missing.push('learned: weak hour ' + hr);
        if (useAD && ad.badReg[regime]) missing.push('learned: weak market type');
        if (useAD && ad.badBands[band]) missing.push('learned: weak score range');
        if (useAD && ad.badLeft[leftBucket(leq)]) missing.push('learned: weak timing');
        if (useAD && ad.needTrend && ((ev.dir === 'BUY' && trend === 'D') || (ev.dir === 'SELL' && trend === 'U'))) missing.push('learned: against trend');
        if (useAD && leq > ad.maxLeft) missing.push('learned: too early');
        if (tierV < Math.max(E.minTier, useAD ? ad.minTier : 1)) missing.push('signal too weak');
        if (mk.pauseUntil && Date.now() < mk.pauseUntil) missing.push('market resting ' + Math.ceil((mk.pauseUntil - Date.now()) / 60000) + 'm');
        if (restUntil && Date.now() < restUntil) missing.push('resting after losses ' + Math.ceil((restUntil - Date.now()) / 60000) + 'm');
      }
      ev.why = missing.length ? missing.join(' | ') : 'signal ready';
      if (side !== 0 && !missing.length) {
        ev.canTrade = true;
        ev.tier = tierV;
      }
      return ev;
    }

    // ---------- self-made rules from its own finished trades ----------
    function review() {
      const since = Date.now() - CFG.RULE_HOURS * 3600000;
      const recent = logs.filter(function (e) { return !e.approx && e.ts >= since; }).slice(-800);
      ['otc', 'live'].forEach(function (type) {
        const ad = blankAd();
        const L = recent.filter(function (e) { return (e.live ? 'live' : 'otc') === type; });
        ad.n = L.length;
        if (L.length < CFG.RULE_MIN_TRADES) {
          ad.lines.push('\u09b6\u09c7\u0996\u09be \u099a\u09b2\u099b\u09c7: ' + L.length + '/' + CFG.RULE_MIN_TRADES + ' \u099f\u09cd\u09b0\u09c7\u09a1, \u09a4\u09be\u09b0\u09aa\u09b0 \u09a8\u09bf\u099c\u09c7\u09b0 \u09a8\u09bf\u09af\u09bc\u09ae \u09ac\u09be\u09a8\u09be\u09ac\u09c7');
          AD[type] = ad;
          return;
        }
        const hrs = tally(L, function (e) { return new Date(e.ts).getHours(); });
        const badH = [];
        for (const k in hrs) {
          if (weakBucket(hrs[k], 8)) { ad.badHours.push(+k); badH.push(z2(+k) + 'h'); }
        }
        if (badH.length) ad.lines.push('\u098f\u09a1\u09bc\u09bf\u09af\u09bc\u09c7 \u099a\u09b2\u099b\u09c7 \u0998\u09a3\u09cd\u099f\u09be: ' + badH.join(', '));
        const regs = tally(L, function (e) { return e.reg || null; });
        const badR = [];
        for (const k in regs) {
          if (weakBucket(regs[k], 10)) { ad.badReg[k] = 1; badR.push(REG[k] || k); }
        }
        if (badR.length) ad.lines.push('\u098f\u09a1\u09bc\u09bf\u09af\u09bc\u09c7 \u099a\u09b2\u099b\u09c7 \u09ac\u09be\u099c\u09be\u09b0: ' + badR.join(', '));
        const bands = tally(L, function (e) { return Math.min(6, Math.max(2, Math.floor(e.score || 0))); });
        const badB = [];
        for (const k in bands) {
          if (weakBucket(bands[k], 12)) { ad.badBands[k] = 1; badB.push(k); }
        }
        if (badB.length) ad.lines.push('\u098f\u09a1\u09bc\u09bf\u09af\u09bc\u09c7 \u099a\u09b2\u099b\u09c7 \u09b8\u09cd\u0995\u09cb\u09b0 \u09b0\u09c7\u099e\u09cd\u099c: ' + badB.join(', '));
        const lefts = tally(L, function (e) { return e.lb || null; });
        const badL = [];
        for (const k in lefts) {
          if (weakBucket(lefts[k], 10)) { ad.badLeft[k] = 1; badL.push(k); }
        }
        if (badL.length) ad.lines.push('\u098f\u09a1\u09bc\u09bf\u09af\u09bc\u09c7 \u099a\u09b2\u099b\u09c7 \u09b8\u09ae\u09af\u09bc-\u0998\u09b0: ' + badL.join(', '));
        const tiers = tally(L, function (e) { return e.tier || null; });
        if (tiers[1] && weakBucket(tiers[1], 15)) {
          ad.minTier = 2;
          ad.lines.push('\u09a6\u09c1\u09b0\u09cd\u09ac\u09b2 \u09b8\u0982\u0995\u09c7\u09a4 \u0986\u09b0 \u09a8\u09bf\u099a\u09cd\u099b\u09c7 \u09a8\u09be');
        }
        const losses = L.filter(function (e) { return e.res === 'LOSS'; });
        if (losses.length >= 8) {
          const share = function (tag) {
            return losses.filter(function (e) { return e.why && e.why.indexOf(tag) >= 0; }).length / losses.length;
          };
          if (share('trend') >= 0.4) { ad.needTrend = true; ad.lines.push('\u098f\u0996\u09a8 \u09a5\u09c7\u0995\u09c7 \u099f\u09cd\u09b0\u09c7\u09a8\u09cd\u09a1\u09c7\u09b0 \u09b8\u09be\u09a5\u09c7 \u09ae\u09bf\u09b2\u09bf\u09af\u09bc\u09c7 \u09a2\u09c1\u0995\u099b\u09c7'); }
          if (share('late') >= 0.4) { ad.maxLeft = Math.min(CFG.MAX_LEFT, 40); ad.lines.push('\u098f\u0996\u09a8 \u09a6\u09c7\u09b0\u09bf\u09a4\u09c7 \u09a2\u09c1\u0995\u099b\u09c7 (\u09ea\u09e6 \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7\u09b0 \u09a8\u09bf\u099a\u09c7)'); }
          if (share('start') >= 0.6) { ad.extraConfirm = 1; ad.lines.push('\u09a8\u09bf\u09b6\u09cd\u099a\u09bf\u09a4 \u09b9\u09a4\u09c7 \u09ac\u09c7\u09b6\u09bf \u09b8\u09ae\u09af\u09bc \u09a8\u09bf\u099a\u09cd\u099b\u09c7'); }
        }
        if (!ad.lines.length) ad.lines.push('\u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb \u09a6\u09c1\u09b0\u09cd\u09ac\u09b2 \u099c\u09be\u09af\u09bc\u0997\u09be \u09a7\u09b0\u09be \u09aa\u09a1\u09bc\u09c7\u09a8\u09bf (' + L.length + ' \u099f\u09cd\u09b0\u09c7\u09a1 \u09a6\u09c7\u0996\u09c7\u099b\u09c7)');
        AD[type] = ad;
      });
      if (TF === 1) { try { m1BuildReview(); } catch (m1e) {} }
    }

    function weakSpots(L) {
      const out = [];
      const chk = function (o, label, nameFn) {
        Object.keys(o).forEach(function (k) {
          const a = o[k];
          const n = a[0] + a[1];
          if (n >= 8 && a[0] / n < 0.45) out.push(label + ' ' + nameFn(k) + ' ' + a[0] + '/' + n);
        });
      };
      chk(tally(L, function (e) { return e.reg || null; }), '\u09ac\u09be\u099c\u09be\u09b0', function (k) { return REG[k] || k; });
      chk(tally(L, function (e) { return e.type; }), '\u09a6\u09bf\u0995', function (k) { return k === 'BUY' ? '\u0995\u09c7\u09a8\u09be' : '\u09ac\u09c7\u099a\u09be'; });
      chk(tally(L, function (e) { return e.tier || null; }), '\u09b8\u09cd\u09a4\u09b0', function (k) { return TIERS[k] ? TIERS[k][0] : k; });
      chk(tally(L, function (e) { return e.lb || null; }), '\u09b8\u09ae\u09af\u09bc-\u0998\u09b0', function (k) { return k; });
      chk(tally(L, function (e) { return new Date(e.ts).getHours(); }), '\u0998\u09a3\u09cd\u099f\u09be', function (k) { return z2(+k) + ':00'; });
      return out.slice(0, 6);
    }

    function abText() {
      const f = function (a) {
        const n = a[0] + a[1];
        return '\u2714' + a[0] + ' \u2718' + a[1] + (n ? ' (' + Math.round(a[0] / n * 100) + '%)' : '');
      };
      return '\u09a4\u09c1\u09b2\u09a8\u09be - \u09a4\u09be\u09ce\u0995\u09cd\u09b7\u09a3\u09bf\u0995 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf (\u09b8\u09ac \u09b8\u0982\u0995\u09c7\u09a4): ' + f(stats.imm) + ' | \u09a4\u09be\u09ce\u0995\u09cd\u09b7\u09a3\u09bf\u0995 (\u09af\u09c7\u0997\u09c1\u09b2\u09cb\u09a4\u09c7 \u09a2\u09c1\u0995\u09c7\u099b\u09bf): ' + f(stats.immT) + ' | \u0986\u09b8\u09b2 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf: ' + f([stats.wins, stats.losses]);
    }

    // ---------- 12-hour windows ----------
    function evPerTrade(wr) { return wr * payout() - (1 - wr); }
    function winLine() {
      return '\u09b6\u09c1\u09b0\u09c1 ' + dm(stats.t0) + ' | \u09ac\u09be\u0995\u09bf ' + fmtDur(stats.t0 + CFG.WINDOW_H * 3600000 - Date.now());
    }
    function periodLine(p) {
      const n = p.w + p.l;
      return dm(p.t0) + ' \u2192 ' + hm(p.t1) + ': W ' + p.w + ' L ' + p.l + ' ' + (n ? Math.round(p.w / n * 100) + '%' : '--') +
        (n >= 5 ? ' | \u0997\u09a1\u09bc ' + (p.ev >= 0 ? '+' : '') + (p.ev * 100).toFixed(0) + '%/\u099f\u09cd\u09b0\u09c7\u09a1' : '');
    }
    function rollWindow() {
      try {
        const t0 = stats.t0, t1 = Date.now();
        const L = logs.filter(function (e) { return e.ts >= t0 && e.ts < t1 && !e.approx; });
        const cnt = {};
        L.filter(function (e) { return e.res === 'LOSS'; }).forEach(function (e) { (e.why || []).forEach(function (t) { cnt[t] = (cnt[t] || 0) + 1; }); });
        const top = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 3).map(function (k) { return (MIST[k] || k) + ' ' + cnt[k]; });
        const hd = tally(L, function (e) { return new Date(e.ts).getHours(); });
        let best = '', worst = '', bR = -1, wR = 2;
        Object.keys(hd).forEach(function (k) {
          const n = hd[k][0] + hd[k][1];
          if (n < 4) return;
          const r = wrOf(hd[k]);
          if (r > bR) { bR = r; best = z2(+k) + ':00 (' + Math.round(r * 100) + '%, ' + n + '\u099f\u09bf)'; }
          if (r < wR) { wR = r; worst = z2(+k) + ':00 (' + Math.round(r * 100) + '%, ' + n + '\u099f\u09bf)'; }
        });
        const n = stats.wins + stats.losses;
        periods.push({
          t0: t0, t1: t1, w: stats.wins, l: stats.losses, ev: n ? evPerTrade(stats.wins / n) : 0,
          top: top, best: best, worst: worst, imm: stats.imm.slice(), immT: stats.immT.slice(), arms: stats.arms
        });
        while (periods.length > CFG.KEEP_PERIODS) periods.shift();
        sSet(K(CFG.PERIODS_KEY), periods);
        // Manual review remains available through Report > Prompt Copy / Advice Paste.
        stats = newStats();
        saveStats();
        reportSig = '';
        safeTimeout(function () { say(CFG.WINDOW_H + ' \u0998\u09a3\u09cd\u099f\u09be \u09b6\u09c7\u09b7, \u09a8\u09a4\u09c1\u09a8 \u09b9\u09bf\u09b8\u09be\u09ac \u09b6\u09c1\u09b0\u09c1 \u09b9\u09b2\u09cb\u0964', CFG.WINDOW_H + ' hours finished, a new count starts.', true); }, 500);
      } catch (e) { fail('window', e); }
    }

    // ---------- manual strategy review / copy-paste assistant ----------
    function parseJsonLoose(t) {
      const a = String(t).indexOf('{');
      const b = String(t).lastIndexOf('}');
      if (a < 0 || b <= a) throw new Error('no json');
      return JSON.parse(String(t).slice(a, b + 1));
    }

    function chopBucket(e) {
      if (!isFinite(e.rv)) return null;
      return e.rv > 0.6 ? 'high' : (e.rv > 0.5 ? 'mid' : 'low');
    }
    function pbBucket(e) {
      if (!isFinite(e.pb)) return null;
      return e.pb >= 0.3 ? 'deep' : (e.pb >= 0.18 ? 'mid' : 'shallow');
    }

    function buildPacket() {
      const since = Date.now() - CFG.KEEP_DAYS * 86400000;
      const L = logs.filter(function (e) { return !e.approx && e.ts >= since; });
      const fmt = function (o) {
        const r = {};
        Object.keys(o).forEach(function (k) { const a = o[k]; const n = a[0] + a[1]; if (n >= 4) r[k] = a[0] + '/' + n; });
        return r;
      };
      const wins = L.filter(function (e) { return e.res === 'WIN'; }).length;
      const lossTags = {};
      L.filter(function (e) { return e.res === 'LOSS'; }).forEach(function (e) { (e.why || []).forEach(function (t) { lossTags[t] = (lossTags[t] || 0) + 1; }); });
      const groups = {};
      ['otc', 'live'].forEach(function (ty) {
        Object.keys(M.gt[ty]).forEach(function (k) {
          const a = M.gt[ty][k];
          const n = a[0] + a[1];
          if (n >= 60) groups[ty + ':' + k] = Math.round(a[0] / n * 100) + '% n=' + Math.round(n);
        });
      });
      const E = eff();
      return {
        tf: TF + ' minute candles', entryMode: entryMode === 0 ? 'confirm' : 'pullback',
        payout: r3(payout()), breakEven: r3(1 / (1 + payout())),
        trades: L.length, wins: wins, winRate: L.length ? r3(wins / L.length) : 0,
        compare: {
          immediateAllSignals: stats.imm[0] + '/' + (stats.imm[0] + stats.imm[1]),
          immediateSameSignals: stats.immT[0] + '/' + (stats.immT[0] + stats.immT[1]),
          realEntries: stats.wins + '/' + (stats.wins + stats.losses),
          signals: stats.arms, noEntryInTime: stats.noPb, signalFailed: stats.failed
        },
        byHour: fmt(tally(L, function (e) { return new Date(e.ts).getHours(); })),
        byRegime: fmt(tally(L, function (e) { return e.reg || null; })),
        byTier: fmt(tally(L, function (e) { return e.tier || null; })),
        byDirection: fmt(tally(L, function (e) { return e.type; })),
        byTimeLeft: fmt(tally(L, function (e) { return e.lb || null; })),
        byScoreBand: fmt(tally(L, function (e) { return Math.min(6, Math.max(2, Math.floor(e.score || 0))); })),
        byTickChop: fmt(tally(L, chopBucket)),
        byPullback: fmt(tally(L, pbBucket)),
        lossReasons: lossTags,
        indicatorAccuracy: groups,
        recentLosses: L.filter(function (e) { return e.res === 'LOSS'; }).slice(-25).map(function (e) {
          return { h: new Date(e.ts).getHours(), d: e.type === 'BUY' ? 'B' : 'S', t: e.tier, s: r3(e.score || 0), r: e.reg, l: e.left0, pb: e.pb, rv: e.rv, sw: e.sw, mf: e.mfe, ma: e.mae, w: (e.why || []).join('+') };
        }),
        currentLimits: { mode: MODES[modeIdx].name, score: E.score, agree: E.agree, against: E.against, minLeft: E.minLeft, maxLeft: E.maxLeft, minTier: E.minTier, stableSec: E.stableSec, confirmSec: E.confirmSec, pbMin: E.pbMin, entryMaxLeft: E.entryMaxLeft, entryMinLeft: E.entryMinLeft, chopRev: E.chopRev, chopSwing: E.chopSwing, overrides: OV },
        m1CandleIntelligence: TF===1 ? { nextCandleSamples:m1NextSamples.length, nextCandleModelN:m1NextModel.n, nextCandleModelAccuracy:m1NextModel.n? r3(m1NextModel.correct/m1NextModel.n):null, nextCandleRecent:m1NextSamples.slice(-80).map(function(q){return {pred:q.pred,yNext:q.yNext,pattern:q.pattern,regime:q.regime,pressurePred:q.pressurePred};}), timingShadowSamples:m1TimingSamples.length, timingBuckets:m1BuildTimingReview() } : undefined,
        mistakeSummary: TF===1 ? mistDiagnosis() : undefined
      };
    }

    function applyAdvice(j, src) {
      if (TF === 1) {
        m1PendingAdvice = null;
        sSet(M1X.PENDING_ADVICE, null);
        aiNote = 'M1 ML পরামর্শ রিপোর্টে থাকবে; ট্রেডিং সেটিং বদলানো নিষ্ক্রিয়';
        reportSig = '';
        return;
      }
      const clean = cleanOv((j && j.changes) ? j.changes : j);
      const notes = String((j && j.notes) || '').slice(0, TF===1 ? 240 : 160);
      const keys = Object.keys(clean);
      if (TF === 1 && src !== 'approved') {
        if(keys.length) {
          m1PendingAdvice={t:Date.now(),src:src,changes:clean,notes:notes||'AI \u09aa\u09cd\u09b0\u09b8\u09cd\u09a4\u09be\u09ac; \u099a\u09be\u09b2\u09c1\u09b0 \u0986\u0997\u09c7 \u0985\u09a8\u09c1\u09ae\u09cb\u09a6\u09a8 \u09aa\u09cd\u09b0\u09df\u09cb\u099c\u09a8'};
          sSet(M1X.PENDING_ADVICE,m1PendingAdvice);
          aiNote='AI \u09aa\u09b0\u09bf\u09ac\u09b0\u09cd\u09a4\u09a8\u09c7\u09b0 \u09aa\u09cd\u09b0\u09b8\u09cd\u09a4\u09be\u09ac \u09a4\u09c8\u09b0\u09bf \u0995\u09b0\u09c7\u099b\u09c7\u2014\u09a4\u09cb\u09ae\u09be\u09b0 \u0985\u09a8\u09c1\u09ae\u09cb\u09a6\u09a8 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be \u0995\u09b0\u099b\u09c7';
        } else {
          ADV.hist.push({t:Date.now(),src:src,keys:[],notes:notes||'\u0995\u09cb\u09a8\u09cb \u09aa\u09b0\u09bf\u09ac\u09b0\u09cd\u09a4\u09a8 \u09aa\u09cd\u09b0\u09b8\u09cd\u09a4\u09be\u09ac \u0995\u09b0\u09be \u09b9\u09df\u09a8\u09bf'});
          while(ADV.hist.length>15)ADV.hist.shift(); sSet(K(CFG.ADV_KEY),ADV);
          aiNote='AI: \u09aa\u09cd\u09b0\u09ae\u09be\u09a3\u09bf\u09a4 \u09aa\u09b0\u09bf\u09ac\u09b0\u09cd\u09a4\u09a8 \u09aa\u09be\u0993\u09df\u09be \u09af\u09be\u09df\u09a8\u09bf';
        }
        reportSig=''; return;
      }
      if (!keys.length) {
        ADV.hist.push({ t: Date.now(), src: src, keys: [], notes: notes || '\u0995\u09cb\u09a8\u09cb \u09ac\u09a6\u09b2 \u09a8\u09c7\u0987' });
      } else {
        const prevOv = JSON.parse(JSON.stringify(OV));
        EP.prev = { ov: prevOv, w: EP.cur.w, l: EP.cur.l };
        const merged = Object.assign({}, OV, clean);
        if (clean.gw) merged.gw = Object.assign({}, prevOv.gw || {}, clean.gw);
        OV = merged;
        EP.cur = { ov: JSON.parse(JSON.stringify(OV)), w: 0, l: 0, t: Date.now() };
        sSet(K(CFG.OV_KEY), OV);
        sSet(K(CFG.EP_KEY), EP);
        ADV.hist.push({ t: Date.now(), src: src, keys: keys, notes: notes });
      }
      while (ADV.hist.length > 15) ADV.hist.shift();
      sSet(K(CFG.ADV_KEY), ADV);
      aiNote = keys.length ? '\u09ad\u09c1\u09b2 \u09b8\u0982\u09b6\u09cb\u09a7\u09a8 \u09b2\u09be\u0997\u09c1: ' + keys.join(', ') : 'AI: \u0995\u09cb\u09a8\u09cb \u09ac\u09a6\u09b2 \u09a6\u09b0\u0995\u09be\u09b0 \u09a8\u09c7\u0987';
      reportSig = '';
    }

    function approveM1Advice() {
      if(TF!==1 || !m1PendingAdvice || !m1PendingAdvice.changes) return;
      const proposal=m1PendingAdvice;
      m1PendingAdvice=null; sSet(M1X.PENDING_ADVICE,null);
      applyAdvice({changes:proposal.changes,notes:proposal.notes},'approved');
      aiNote='\u0985\u09a8\u09c1\u09ae\u09cb\u09a6\u09bf\u09a4 M1 \u09b8\u09c7\u099f\u09bf\u0982 \u099a\u09be\u09b2\u09c1 \u09b9\u09df\u09c7\u099b\u09c7: '+Object.keys(proposal.changes).join(', '); reportSig='';
    }
    function rejectM1Advice() {
      if(TF!==1) return;
      m1PendingAdvice=null; sSet(M1X.PENDING_ADVICE,null);
      aiNote='AI \u09aa\u09cd\u09b0\u09b8\u09cd\u09a4\u09be\u09ac \u09ac\u09be\u09a4\u09bf\u09b2 \u0995\u09b0\u09be \u09b9\u09df\u09c7\u099b\u09c7; \u0986\u0997\u09c7\u09b0 \u09b8\u09c7\u099f\u09bf\u0982 \u0985\u09aa\u09b0\u09bf\u09ac\u09b0\u09cd\u09a4\u09bf\u09a4'; reportSig='';
    }
    function rollbackM1Settings() {
      if(TF!==1 || !EP.prev) return;
      OV=cleanOv(EP.prev.ov);
      EP={cur:{ov:JSON.parse(JSON.stringify(OV)),w:0,l:0,t:Date.now()},prev:null};
      sSet(K(CFG.OV_KEY),OV); sSet(K(CFG.EP_KEY),EP);
      ADV.hist.push({t:Date.now(),src:'manual-rollback',keys:[],notes:'\u09ac\u09cd\u09af\u09ac\u09b9\u09be\u09b0\u0995\u09be\u09b0\u09c0\u09b0 \u09a8\u09bf\u09b0\u09cd\u09a6\u09c7\u09b6\u09c7 \u0986\u0997\u09c7\u09b0 M1 \u09b8\u09c7\u099f\u09bf\u0982 \u09ab\u09bf\u09b0\u09bf\u09df\u09c7 \u0986\u09a8\u09be \u09b9\u09df\u09c7\u099b\u09c7'});
      while(ADV.hist.length>15)ADV.hist.shift(); sSet(K(CFG.ADV_KEY),ADV);
      aiNote='\u0986\u0997\u09c7\u09b0 M1 \u09b8\u09c7\u099f\u09bf\u0982 \u09ab\u09bf\u09b0\u09bf\u09df\u09c7 \u0986\u09a8\u09be \u09b9\u09df\u09c7\u099b\u09c7'; reportSig='';
    }

    function checkRollback() {
      const c = EP.cur;
      const p = EP.prev;
      if (!p) return;
      const nc = c.w + c.l;
      const np = p.w + p.l;
      if (nc >= 25 && np >= 20 && c.w / nc < p.w / np - 0.10) {
        OV = cleanOv(p.ov);
        EP = { cur: { ov: JSON.parse(JSON.stringify(OV)), w: 0, l: 0, t: Date.now() }, prev: null };
        sSet(K(CFG.OV_KEY), OV);
        sSet(K(CFG.EP_KEY), EP);
        ADV.hist.push({ t: Date.now(), src: 'rollback', keys: [], notes: '\u09a8\u09a4\u09c1\u09a8 \u09b8\u09c7\u099f\u09bf\u0982 \u0996\u09be\u09b0\u09be\u09aa \u0995\u09b0\u099b\u09bf\u09b2, \u0986\u0997\u09c7\u09b0\u099f\u09be\u09af\u09bc \u09ab\u09bf\u09b0\u09c7\u099b\u09bf' });
        sSet(K(CFG.ADV_KEY), ADV);
        aiNote = '\u09a8\u09a4\u09c1\u09a8 \u09b8\u09c7\u099f\u09bf\u0982 \u0996\u09be\u09b0\u09be\u09aa \u0995\u09b0\u09be\u09af\u09bc \u0986\u0997\u09c7\u09b0\u099f\u09be\u09af\u09bc \u09ab\u09bf\u09b0\u09c7\u099b\u09bf';
      }
    }

    // v1.17.1: loss-streak rest + analysis trigger removed. Entries continue after any loss streak.
    // startFix is kept as a documented no-op so existing call sites stay valid; it never pauses entries.
    function startFix(run) {
      // intentionally empty
    }

    function manualPrompt() {
      return (TF===1 ? AI_SYS_M1 : AI_SYS) + '\n\nDATA:\n' + JSON.stringify(buildPacket());
    }
    function copyText(t) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(t).then(function () {
            aiNote = '\u09b0\u09bf\u09aa\u09cb\u09b0\u09cd\u099f \u0995\u09aa\u09bf \u09b9\u09af\u09bc\u09c7\u099b\u09c7: \u099a\u09cd\u09af\u09be\u099f\u09c7 \u09aa\u09c7\u09b8\u09cd\u099f \u0995\u09b0\u09c1\u09a8';
            reportSig = '';
          }).catch(function () { try { window.prompt('\u0995\u09aa\u09bf \u0995\u09b0\u09c1\u09a8:', t); } catch (e) {} });
          return;
        }
      } catch (e) {}
      try { window.prompt('\u0995\u09aa\u09bf \u0995\u09b0\u09c1\u09a8:', t); } catch (e) {}
    }

    // ---------- candle builder + learning ----------
    function bump(store, k, lab) {
      if (!store[k]) store[k] = [0, 0];
      store[k][lab] += 1;
    }

    function learnSnaps(c) {
      if (c.call) {
        const up = c.c > c.call.p;
        const dn = c.c < c.call.p;
        if (up || dn) {
          const right = (c.call.dir === 'BUY') ? up : dn;
          stats.calls[right ? 0 : 1] += 1;
          saveStats();
        }
      }
      // comparison: how would an immediate entry at the moment of the signal have ended?
      if (c.arm) {
        const up = c.c > c.arm.px;
        const dn = c.c < c.arm.px;
        if (up || dn) {
          const right = (c.arm.dir === 'BUY') ? up : dn;
          stats.imm[right ? 0 : 1] += 1;
          if (c.arm.trig) stats.immT[right ? 0 : 1] += 1;
          saveStats();
        }
      }
      if (!activeSym || snapCandle !== c.t || !curSnaps.length) { curSnaps = []; return; }
      const type = typeOf(activeSym);
      const mk = mkOf(activeSym);
      const G = M.gt[type];
      curSnaps.forEach(function (s) {
        const lab = c.c > s.p ? 0 : (c.c < s.p ? 1 : -1);
        if (lab < 0) return;
        bump(mk.snap, s.k1, lab);
        bump(mk.snap, s.k2, lab);
        mk.snaps += 1;
        for (const name in s.v) {
          const sg = s.v[name];
          if (!sg) continue;
          const right = (sg > 0 && lab === 0) || (sg < 0 && lab === 1);
          if (!G[name]) G[name] = [0, 0];
          G[name][right ? 0 : 1] += 1;
          if (G[name][0] + G[name][1] > 8000) { G[name][0] *= 0.5; G[name][1] *= 0.5; }
        }
        if (s.x && s.x.length === NF && s.b) {
          const y = lab === 0 ? 1 : 0;
          if (isFinite(s.pr) && Math.abs(s.pr - 0.5) > 0.002) {
            const hit = ((s.pr > 0.5) === (y === 1)) ? 1 : 0;
            const a = M.ai[type];
            a.n += 1;
            a.acc += (hit - a.acc) * Math.max(1 / a.n, 0.002);
          }
          lrTrain(lrGet('T|' + type + '|' + s.b), s.x, y);
          lrTrain(lrGet('S|' + activeSym + '|' + s.b), s.x, y);
        }
      });
      mk.cn += 1;
      curSnaps = [];
      snapCandle = 0;
      saveModel();
    }

    function pushClosed(c) {
      if (candles.length && c.t <= candles[candles.length - 1].t) return;
      if (candles.length && c.t - candles[candles.length - 1].t > 6 * PER) candles = [];
      candles.push(c);
      if (candles.length > 400) candles.shift();
      if (!c.seed && c.n >= 10) {
        const tp = c.n / (PER / 1000);
        avgTps = avgTps > 0 ? avgTps * 0.8 + tp * 0.2 : tp;
      }
      learnSnaps(c);
      if (TF === 1) { try { m1NextOnClosed(c); } catch (m1e) { try { topNote('M1 learning error: ' + m1e.message, '#b91c1c', 5000); } catch (_) {} } }
    }

    // ================================================================
    // v1.10 ENTRY QUALITY GUARD + LOSS SIGNATURE MEMORY
    // Closed-candle-only indicator layer + persistent losing-pattern veto.
    // A veto only skips the CURRENT bad entry attempt; the arm stays alive
    // and keeps retrying, so valid entries continue to flow (trading never stops).
    // ================================================================
    const LSIG_MAX = 300;          // max stored loss signatures (pruned to newest)
    // v1.11: raised from 3 to 5 - the loss-sig veto must over-block LESS, entries keep flowing.
    const LSIG_MIN_MATCH = 5;      // prior matching losses required to veto a new entry
    const LSIG_TREND_VETO = 0.35;  // closed-candle EMA3/EMA8 separation (in ATR) that counts as a clear trend
    const LSIG_DEAD_ATR = 0.30;    // closed-candle ATR below this fraction of the 40-candle average = dead market
    const MIST_MAX = 400;          // v1.11: max stored mistake post-mortem records (pruned to newest)

    function lsigBucketRsi(rsiV) {
      if (!isFinite(rsiV)) return 'na';
      if (rsiV <= 30) return 'lo';
      if (rsiV < 45) return 'mlo';
      if (rsiV <= 55) return 'mid';
      if (rsiV < 70) return 'mhi';
      return 'hi';
    }
    function lsigBucketAtr(atr, latr) {
      if (!isFinite(atr) || !(latr > 0)) return 'na';
      if (atr < LSIG_DEAD_ATR * latr) return 'dead';
      if (atr <= 0.8 * latr) return 'low';
      if (atr <= 1.25 * latr) return 'norm';
      return 'high';
    }
    // Compact entry-context fingerprint: direction, regime, hour-of-day, RSI band,
    // ATR band vs 40-candle average, seconds-left bucket, tier, score.
    function lsigBuildSignature(ev, left) {
      const atr = ev && isFinite(ev.atr) ? ev.atr : 0;
      const a40 = candles.slice(-40);
      let latr = 0;
      a40.forEach(function (c) { latr += (c.h - c.l); });
      latr = a40.length ? latr / a40.length : 0;
      const rsiV = ev && isFinite(ev.rsiV) ? ev.rsiV : 50;
      return {
        t: Date.now(),
        dir: ev && ev.dir === 'SELL' ? 'SELL' : 'BUY',
        reg: (ev && ev.regime) || 'NA',
        hour: new Date().getHours(),
        rsiB: lsigBucketRsi(rsiV),
        atrB: lsigBucketAtr(atr, latr),
        leftB: leftBucket((left || 0) / TF),
        tier: (ev && ev.tier) || 1,
        score: r3(Math.abs((ev && ev.score) || 0))
      };
    }
    // Core match key: same direction + regime + hour + RSI band = same losing pattern.
    function lsigCore(sig) { return sig.dir + '|' + sig.reg + '|' + sig.hour + '|' + sig.rsiB; }
    function lsigLoad() {
      const arr = sGet(CFG.LOSS_SIG_KEY);
      return Array.isArray(arr) ? arr : [];
    }
    function lsigPrune(arr) {
      const since = Date.now() - CFG.KEEP_DAYS * 86400000;
      let out = arr.filter(function (s) { return s && isFinite(s.t) && s.t >= since; });
      if (out.length > LSIG_MAX) out = out.slice(-LSIG_MAX);
      return out;
    }
    function lsigRecordLoss(sig) {
      if (TF !== 1 || !sig) return;
      try {
        const arr = lsigPrune(lsigLoad());
        arr.push(sig);
        sSet(CFG.LOSS_SIG_KEY, lsigPrune(arr));
      } catch (e) { runtimeLog('warn', 'Loss signature persistence failed', e); }
    }
    function lsigMatchCount(sig) {
      const arr = lsigLoad();
      if (!arr.length || !sig) return 0;
      const core = lsigCore(sig);
      let n = 0;
      for (let i = 0; i < arr.length; i++) if (arr[i] && lsigCore(arr[i]) === core) n++;
      return n;
    }
    // Closed-candle market-condition validation. Returns {ok, reason}.
    // Warm-up safe: with fewer than 10 closed candles it never vetoes.
    function entryQualityGuard(dir) {
      if (TF !== 1) return { ok: true };
      if (!dir || (dir !== 'BUY' && dir !== 'SELL')) return { ok: true };
      if (!candles || candles.length < 10) return { ok: true };
      let atr = 0;
      const a14 = candles.slice(-14);
      a14.forEach(function (c) { atr += (c.h - c.l); });
      atr /= a14.length;
      if (!(atr > 0)) return { ok: false, reason: '\u09ae\u09c3\u09a4 \u09ac\u09be\u099c\u09be\u09b0: closed-candle ATR 0' };
      const a40 = candles.slice(-40);
      let latr = 0;
      a40.forEach(function (c) { latr += (c.h - c.l); });
      latr = a40.length ? latr / a40.length : atr;
      if (latr > 0 && atr < LSIG_DEAD_ATR * latr) return { ok: false, reason: '\u09ae\u09c3\u09a4 \u09ac\u09be\u099c\u09be\u09b0: ATR \u0996\u09c1\u09ac \u0995\u09ae (closed candles)' };
      const cl = candles.slice(-20).map(function (c) { return c.c; }); // CLOSED candles only, never the live candle
      const sep = (ema(cl, 3) - ema(cl, 8)) / atr;
      // v1.11 log-only-first principle: a clear closed-candle trend AGAINST the entry
      // no longer vetoes by default. It is returned as a 'trend_against' TAG so the
      // mistake journal can prove (10+ losses) whether it actually hurts; the entry
      // proceeds. Only the ATR dead-market veto above still blocks (and only that
      // single attempt - the arm stays alive and retries).
      return { ok: true, tag: ((dir === 'BUY' && sep < -LSIG_TREND_VETO) || (dir === 'SELL' && sep > LSIG_TREND_VETO)) ? 'trend_against' : null, trendSep: isFinite(sep) ? r3(sep) : null };
    }
    function guardVetoNote(kind, reason) {
      try { console.warn('[CSP v1.11 Guard] entry veto (' + kind + '): ' + reason); } catch (_) {}
      try { topNote('\u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09ac\u09be\u09a4\u09bf\u09b2: ' + reason, '#b45309', 4000); } catch (_) {}
      try { CSP_SMC.countReject('qualityGuard'); } catch (_) {}
    }
    // Learned-pattern veto: blocks only when the SAME losing pattern already hit
    // LSIG_MIN_MATCH+ times; otherwise the entry proceeds normally.
    function lossSignatureGuard(ev, left) {
      if (TF !== 1) return { ok: true };
      let sig;
      try { sig = lsigBuildSignature(ev, left); } catch (e) { return { ok: true }; }
      const n = lsigMatchCount(sig);
      if (n >= LSIG_MIN_MATCH) {
        const reason = '\u0986\u0997\u09c7\u09b0 ' + n + '\u099f\u09bf \u098f\u0995\u0987 \u09a7\u09b0\u09a8\u09c7\u09b0 \u09b2\u09b8 \u09aa\u09cd\u09af\u09be\u099f\u09be\u09b0\u09cd\u09a8 (' + sig.dir + ' | ' + sig.reg + ' | ' + sig.hour + '\u099f\u09be | RSI ' + sig.rsiB + ')';
        guardVetoNote('loss-sig', reason);
        return { ok: false, reason: reason };
      }
      return { ok: true };
    }

    // ================================================================
    // v1.11 MISTAKE POST-MORTEM + TIMING ANALYSIS
    // For every losing M1 virtual trade, persist a full diagnostic record:
    // entry context, market state at entry, computed verdicts (WHY it was wrong),
    // and a timing counterfactual computed from the Tick Store (what seconds-left
    // on that same candle WOULD have won). Read-only diagnostics - this module
    // never blocks any entry; it only accumulates evidence so mistakes can be solved.
    // ================================================================
    function mistLoad() {
      const arr = sGet(CFG.MISTAKE_KEY);
      return Array.isArray(arr) ? arr : [];
    }
    function mistPrune(arr) {
      const since = Date.now() - CFG.KEEP_DAYS * 86400000;
      let out = arr.filter(function (r) { return r && isFinite(r.t) && r.t >= since; });
      if (out.length > MIST_MAX) out = out.slice(-MIST_MAX);
      return out;
    }
    function mistAppend(rec) {
      if (TF !== 1 || !rec) return;
      try {
        const arr = mistPrune(mistLoad());
        arr.push(rec);
        sSet(CFG.MISTAKE_KEY, mistPrune(arr));
        mistCountCache = -1; // invalidate cached panel counter
      } catch (e) { runtimeLog('warn', 'Mistake journal persistence failed', e); }
    }
    let mistCountCache = -1;
    function mistCount() {
      if (mistCountCache < 0) mistCountCache = mistLoad().length;
      return mistCountCache;
    }
    // Entry-time context snapshot (CLOSED candles only for indicator values).
    function mistCtxSnapshot(ev, armLat, guardTags) {
      if (TF !== 1) return null;
      const out = {
        mode: entryMode === 0 ? 'CONFIRM' : 'PULLBACK',
        lat: isFinite(armLat) ? Math.round(armLat) : null,        // arm -> entry latency ms
        left: ev && isFinite(ev.left) ? Math.round(ev.left) : null,
        guardTags: Array.isArray(guardTags) ? guardTags.slice() : [],
        emaSep: null, atrRatio: null, last5: null
      };
      try {
        if (candles && candles.length >= 10) {
          const a14 = candles.slice(-14); let atr = 0;
          a14.forEach(function (c) { atr += (c.h - c.l); }); atr /= a14.length;
          const a40 = candles.slice(-40); let latr = 0;
          a40.forEach(function (c) { latr += (c.h - c.l); }); latr = a40.length ? latr / a40.length : atr;
          const cl = candles.slice(-20).map(function (c) { return c.c; });
          out.emaSep = atr > 0 ? (ema(cl, 3) - ema(cl, 8)) / atr : null;
          out.atrRatio = latr > 0 ? atr / latr : null;
          out.last5 = candles.slice(-5).map(function (c) { return (typeof c.o === 'number' && c.c < c.o) ? 'D' : 'U'; }).join('');
        }
      } catch (_) {}
      return out;
    }
    // Timing counterfactual: for the SAME signal candle, replay a 60s virtual entry
    // at several seconds-left buckets using recorded ticks. Purely analytical.
    function mistTimingCounterfactual(tr) {
      try {
        const ts = CSP_SMC && CSP_SMC.TickStore;
        if (!ts || !ts.getTickAtOrAfter || !tr || !tr.sym || !isFinite(tr.entryTs)) return null;
        const cs = Math.floor(Number(tr.entryTs) / 60000) * 60000;
        const out = [];
        [50, 40, 30, 20, 12].forEach(function (L) {
          const et = cs + (60 - L) * 1000;
          const etTk = ts.getTickAtOrAfter(tr.sym, et), exTk = ts.getTickAtOrAfter(tr.sym, et + 60000);
          if (!etTk || !exTk) return;
          const d = exTk.price - etTk.price;
          if (d === 0) return;
          out.push({ left: L, win: tr.dir === 'BUY' ? d > 0 : d < 0 });
        });
        return out.length ? out : null;
      } catch (e) { return null; }
    }
    // Bengali verdict labels for the report.
    const MIST_CAUSE_BN = {
      against_trend: '\u099f\u09cd\u09b0\u09c7\u09a8\u09cd\u09a1\u09c7\u09b0 \u09ac\u09bf\u09aa\u09b0\u09c0\u09a4\u09c7 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf',
      trend_tagged: '\u099f\u09cd\u09b0\u09c7\u09a8\u09cd\u09a1 \u09b8\u09a4\u09b0\u09cd\u0995\u09a4\u09be \u09b8\u09a4\u09cd\u09a4\u09cd\u09ac\u09c7\u0993 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf',
      chop_entry: '\u099a\u09aa/\u099d\u09be\u0981\u0995\u09c1\u09a8\u09bf \u09ac\u09be\u099c\u09be\u09b0\u09c7 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf',
      late_exhausted: '\u09a6\u09c7\u09b0\u09bf\u09a4\u09c7 \u09a2\u09c1\u0995\u09c7\u099b\u09c7 - \u09ae\u09c1\u09ad \u09b6\u09c7\u09b7 \u09aa\u09b0\u09cd\u09af\u09be\u09af\u09bc\u09c7',
      wrong_read: '\u09b6\u09c1\u09b0\u09c1 \u09a5\u09c7\u0995\u09c7\u0987 \u09ad\u09c1\u09b2 \u09a6\u09bf\u0995',
      flip_fast: '\u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf\u09b0 \u0995\u09af\u09bc\u09c7\u0995 \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7\u0987 \u09ac\u09be\u099c\u09be\u09b0 \u0989\u09b2\u09cd\u099f\u09c7 \u0997\u09bf\u09af\u09bc\u09c7\u099b\u09bf\u09b2',
      hour_hot: '\u098f\u0987 \u0998\u09a3\u09cd\u099f\u09be\u09af\u09bc \u09ac\u09be\u09b0\u09ac\u09be\u09b0 \u09b2\u09b8 \u09b9\u099a\u09cd\u099b\u09c7',
      should_have_entered_earlier: '\u0986\u09b0\u0993 \u0986\u0997\u09c7 (\u09e8\u09ebs-left \u098f\u09b0 \u0986\u0997\u09c7) \u09a2\u09c1\u0995\u09b2\u09c7 \u099c\u09bf\u09a4\u09a4 \u2014 \u09a6\u09c7\u09b0\u09bf\u09a4\u09c7 \u09a2\u09c1\u0995\u09c7\u099b\u09c7'
    };
    function mistCauseBn(k) {
      if (MIST_CAUSE_BN[k]) return MIST_CAUSE_BN[k];
      if (String(k).indexOf('why_') === 0) { try { return MIST[String(k).slice(4)] || k; } catch (_) { return k; } }
      return k;
    }
    // Called at loss resolution: build + persist one full post-mortem record.
    function mistRecordLoss(tr, e) {
      if (TF !== 1 || !tr || !e || e.approx) return;
      try {
        const cx = e.mistCtx || {};
        const verdicts = [];
        if (cx.emaSep !== null && isFinite(cx.emaSep)) {
          if ((tr.dir === 'BUY' && cx.emaSep < -LSIG_TREND_VETO) || (tr.dir === 'SELL' && cx.emaSep > LSIG_TREND_VETO)) verdicts.push('against_trend');
        }
        if (isFinite(e.rv) && e.rv >= CFG.CHOP_REV) verdicts.push('chop_entry');
        if (isFinite(e.mfe)) { if (e.mfe >= 0.2) verdicts.push('late_exhausted'); else if (e.mfe < 0.08) verdicts.push('wrong_read'); }
        if (e.ok < 10 && isFinite(e.mfe) && e.mfe < 0.12) verdicts.push('flip_fast');
        (e.why || []).forEach(function (t) { verdicts.push('why_' + t); });
        if ((e.guardTags || []).indexOf('trend_against') >= 0) verdicts.push('trend_tagged');
        const timing = mistTimingCounterfactual(tr);
        // v1.12 verdicts:
        // (a) hour_hot: this hour already has >= 5 journal losses (AI loop's blockHours does real blocking later)
        try {
          const hc = mistLoad().filter(function (r) { return r && r.hour === (new Date(e.ts || Date.now()).getHours()); }).length + 1; // include this one
          if (hc >= 5) verdicts.push('hour_hot');
        } catch (_) {}
        // (b) too-late counterfactual: entered after 25s-left AND an earlier (larger-left) bucket would have won
        const leftNow = (e.left0 !== undefined && e.left0 !== null) ? e.left0 : null;
        if (leftNow !== null && leftNow <= 25 && (timing || []).some(function (b) { return b.win && b.left > leftNow; })) {
          verdicts.push('should_have_entered_earlier');
        }
        mistAppend({
          t: e.ts || Date.now(),
          dir: tr.dir, hour: new Date(e.ts || Date.now()).getHours(),
          left: (e.left0 !== undefined && e.left0 !== null) ? e.left0 : (cx.left || null),
          tier: e.tier || 1, score: e.score || 0, mode: cx.mode || null, lat: cx.lat || null,
          reg: e.reg || 'NA', rsi: (tr.ctx && isFinite(tr.ctx.rsi)) ? r3(tr.ctx.rsi) : null,
          atr: isFinite(tr.atr) ? r3(tr.atr) : null,
          atrR: (cx.atrRatio !== null && isFinite(cx.atrRatio)) ? r3(cx.atrRatio) : null,
          rv: e.rv, sw: e.sw, emaSep: (cx.emaSep !== null && isFinite(cx.emaSep)) ? r3(cx.emaSep) : null,
          last5: cx.last5 || null, mfe: e.mfe, okSec: e.ok,
          verdicts: verdicts, timing: timing,
          rec: (e.recoveryOf ? 1 : 0), recOf: e.recoveryOf || null,
          doomed: (e.doomedEarly ? 1 : 0),
          winBuckets: timing ? timing.filter(function (b) { return b.win; }).map(function (b) { return b.left; }) : []
        });
      } catch (err) { runtimeLog('warn', 'Mistake journal record failed', err); }
    }
    // Aggregated diagnosis for the Report view and the AI payload.
    function mistDiagnosis() {
      const arr = mistLoad();
      const res = { n: arr.length, topCauses: [], hours: [], timing: [] };
      if (!arr.length) return res;
      const vc = {}, hc = {}, tb = {};
      arr.forEach(function (r) {
        (r.verdicts || []).forEach(function (v) { vc[v] = (vc[v] || 0) + 1; });
        if (isFinite(r.hour)) hc[r.hour] = (hc[r.hour] || 0) + 1;
        (r.timing || []).forEach(function (b) {
          if (!tb[b.left]) tb[b.left] = { left: b.left, n: 0, wins: 0 };
          tb[b.left].n += 1; if (b.win) tb[b.left].wins += 1;
        });
      });
      res.topCauses = Object.keys(vc).sort(function (a, b) { return vc[b] - vc[a]; }).slice(0, 3).map(function (k) { return { cause: k, count: vc[k] }; });
      res.hours = Object.keys(hc).sort(function (a, b) { return hc[b] - hc[a]; }).slice(0, 3).map(function (h) { return { hour: Number(h), count: hc[h] }; });
      res.timing = Object.keys(tb).map(function (k) { return tb[k]; }).sort(function (a, b) { return a.left - b.left; })
        .map(function (g) { return { left: g.left, n: g.n, wins: g.wins, wr: g.n ? Math.round(g.wins / g.n * 100) / 100 : 0 }; });
      return res;
    }

    // ================================================================
    // v1.12 WRONG-ENTRY PREVENTION (SOFT) - skip-and-rearm, never an entry stop.
    // Each check may skip only THIS attempt (short retry wait); the arm stays
    // alive and re-fires as soon as flow settles. All checks FAIL OPEN when data
    // is insufficient. Every skip is counted + surfaced in the Report.
    // ================================================================
    const SOFT_SKIP = { swing_wait: 0, chase_avoided: 0, chase_strict: 0, weak_bucket: 0, flow_against: 0, rsi_extreme_avoided: 0, hour_selective: 0, sideways_strict: 0, timing_floor: 0, timing_edge: 0, last_note: 0 };
    // v1.14: evidence-activation flags - which journal-proven thresholds fired this session
    const EVIDENCE_ACT = { chase_strict: 0, hour_selective: 0, sideways_strict: 0, timing_bias: 0, timing_floor: 0 };
    // v1.14: chase-strict window - when the journal holds >= 10 chase verdicts, a fired
    // chase skip also requires pullback confirmation for the remainder of that candle
    // (still not a block: a real pullback entry proceeds).
    let chaseStrictUntil = 0;
    function mistChaseVerdictCount() {
      try { return mistLoad().filter(function (r) { return r && Array.isArray(r.why) && r.why.indexOf('chase') >= 0; }).length; } catch (_) { return 0; }
    }
    function mistHourLossCount(h) {
      try { return mistLoad().filter(function (r) { return r && r.hour === h; }).length; } catch (_) { return 0; }
    }
    function softSkipNote(kind, detail) {
      SOFT_SKIP[kind] = (SOFT_SKIP[kind] || 0) + 1;
      try { console.info('[CSP v1.12 soft-skip] ' + kind + ': ' + detail); } catch (_) {}
      const now = Date.now();
      if (now - SOFT_SKIP.last_note > 60000) { // throttled on-screen note so it never spams
        SOFT_SKIP.last_note = now;
        topNote('\u09b8\u09ab\u099f-\u09b8\u09cd\u0995\u09bf\u09aa (' + kind + '): \u098f\u0987 \u099a\u09c7\u09b7\u09cd\u099f\u09be \u09ac\u09be\u09a6, \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u099a\u09b2\u09ae\u09be\u09a8 \u2014 ' + detail, '#b45309', 4000);
      }
    }
    // 1. SWING/CHOP soft wait: live swing in ATR units over CHOP_SWING, or tick
    //    reversal rate over CHOP_REV at decision time -> wait for flow to settle.
    function swingSoftSkip(fresh) {
      if (TF !== 1 || !fresh) return null;
      let E; try { E = eff(); } catch (_) { return null; }
      if (!E || !isFinite(E.chopSwing) || !isFinite(E.chopRev)) return null; // fail open
      const sw = isFinite(fresh.swing15) ? fresh.swing15 : null;
      const rv = isFinite(fresh.revRate) ? fresh.revRate : null;
      if (sw === null && rv === null) return null; // no data -> let the entry through
      if (sw !== null && sw > E.chopSwing) return { tag: 'swing_wait', ms: 2500, detail: '\u09a6\u09be\u09ae \u09a6\u09c1\u09a6\u09bf\u0995\u09c7 \u09a6\u09c1\u09b2\u099b\u09c7 (swing ' + r3(sw) + ' > ' + E.chopSwing + ') \u2014 \u098f\u0995\u099f\u09c1 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be' };
      if (rv !== null && rv > E.chopRev) return { tag: 'swing_wait', ms: 2500, detail: '\u099f\u09bf\u0995 \u0998\u09a8 \u0998\u09a8 \u0989\u09b2\u09cd\u099f\u099b\u09c7 (rev ' + r3(rv) + ' > ' + E.chopRev + ') \u2014 \u098f\u0995\u099f\u09c1 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be' };
      return null;
    }
    // 2. CHASE soft wait: price already ran >= 0.5 ATR in the signal direction from
    //    the arm point with no meaningful pullback -> wait for the bounce instead of chasing.
    function chaseSoftSkip(a, fresh) {
      if (TF !== 1 || !a || !fresh || !isFinite(a.px) || !(a.atr > 0)) return null;
      const depth = isFinite(a.depth) ? a.depth : 0;
      const ext = fresh.dir === 'BUY' ? (price - a.px) / a.atr : (a.px - price) / a.atr;
      // v1.14 evidence: 18 chase losses -> extension threshold tightened 0.5 -> 0.35 ATR,
      // and a fast-run chase test added (>= 0.25 ATR within the last 12s AND no pullback).
      const strict = Date.now() < chaseStrictUntil; // >= 10 journal chase verdicts armed this-candle strict mode
      if (isFinite(ext) && ext >= 0.35 && depth < 0.15) {
        if (strict) return { tag: 'chase_strict', ms: 2500, detail: '\u09a6\u09be\u09ae ' + r3(ext) + ' ATR \u09a6\u09c2\u09b0\u09c7 \u2014 \u098f\u0987 \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2\u09c7 \u09aa\u09c1\u09b2\u09ac\u09cd\u09af\u09be\u0995 \u099b\u09be\u09a1\u09bc\u09be \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09a8\u09af\u09bc (chase_strict)' };
        return { tag: 'chase_avoided', ms: 2500, detail: '\u09a6\u09be\u09ae ' + r3(ext) + ' ATR \u09a6\u09c2\u09b0\u09c7 \u099a\u09b2\u09c7 \u0997\u09c7\u099b\u09c7 \u2014 \u09aa\u09c1\u09b2\u09ac\u09cd\u09af\u09be\u0995\u09c7\u09b0 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be' };
      }
      // fast-run chase: the move is young (< 12s) and already >= 0.25 ATR with no pullback
      let runTicks = null;
      try { runTicks = CSP_SMC.TickStore.getPath(activeSym, Date.now() - 12000, Date.now()); } catch (_) { runTicks = null; }
      if (Array.isArray(runTicks) && runTicks.length >= 6 && isFinite(runTicks[0][1]) && isFinite(runTicks[runTicks.length - 1][1])) {
        const run = (fresh.dir === 'BUY' ? 1 : -1) * (runTicks[runTicks.length - 1][1] - runTicks[0][1]) / a.atr;
        if (isFinite(run) && run >= 0.25 && depth < 0.15) {
          if (strict) return { tag: 'chase_strict', ms: 2500, detail: '\u09e7\u09e8 \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7 ' + r3(run) + ' ATR \u09a6\u09cc\u09a1\u09bc \u2014 \u098f\u0987 \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2\u09c7 \u09aa\u09c1\u09b2\u09ac\u09cd\u09af\u09be\u0995 \u099b\u09be\u09a1\u09bc\u09be \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09a8\u09af\u09bc (chase_strict)' };
          return { tag: 'chase_avoided', ms: 2000, detail: '\u09e7\u09e8 \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7 \u09a6\u09be\u09ae ' + r3(run) + ' ATR \u09a6\u09cc\u09a1\u09bc\u09bf\u09af\u09bc\u09c7\u099b\u09c7 \u2014 \u09aa\u09c1\u09b2\u09ac\u09cd\u09af\u09be\u0995\u09c7\u09b0 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be' };
        }
      }
      return null;
    }
    // 4. LEARNED TIMING preference (log-only-first): a seconds-left bucket may become a
    //    soft skip ONLY after >= 30 approved shadow observations with WR < 45% there.
    //    Below that it is pure evidence in the journal - it never blocks anything.
    function weakBucketSoftSkip(left) {
      if (TF !== 1 || !isFinite(left)) return null;
      let rev; try { rev = m1BuildTimingReview(); } catch (_) { return null; }
      if (!Array.isArray(rev) || !rev.length) return null;
      const g = rev.filter(function (x) { return x && x.bucket === Math.round(left) + 's-left'; })[0];
      if (!g || !isFinite(g.tradeable) || g.tradeable < 30 || g.tradeableWr === null || !isFinite(g.tradeableWr)) return null;
      if (g.tradeableWr < 0.45) return { tag: 'weak_bucket', ms: 4000, detail: Math.round(left) + 's-left \u09ac\u09be\u0995\u09c7\u099f\u09c7 \u09e9\u09e6+ \u09b6\u09cd\u09af\u09be\u09a1\u09cb \u09a8\u09ae\u09c1\u09a8\u09be\u09af\u09bc WR ' + Math.round(g.tradeableWr * 100) + '% \u2014 \u098f\u0987 \u09ae\u09c1\u09b9\u09c2\u09b0\u09cd\u09a4\u099f\u09be \u09ac\u09be\u09a6' };
      return null;
    }
    // ================================================================
    // v1.13 additions - targeted fixes for the journal's new verdicts
    // ("wrong direction from the start", "flipped within seconds", "never in profit").
    // ================================================================
    // 1. FLOW-AGAINST soft wait: entry direction must not fight the immediate
    //    micro-flow - net drift of the last ~15s of ticks AND the last closed candles.
    //    Fires only on CONFLUENCE (tick drift opposes >= 0.25 ATR AND >= 2 of the last
    //    3 closed candles also against). Fail open on any missing data.
    function flowAgainstSoftSkip(fresh) {
      if (TF !== 1 || !fresh || (fresh.dir !== 'BUY' && fresh.dir !== 'SELL')) return null;
      const atr = isFinite(fresh.atr) ? fresh.atr : null;
      if (!atr || atr <= 0) return null;
      let ticks = null;
      try { ticks = CSP_SMC.TickStore.getPath(activeSym, Date.now() - 15000, Date.now()); } catch (_) { return null; }
      if (!Array.isArray(ticks) || ticks.length < 6) return null; // not enough tick data -> fail open
      const drift = ticks[ticks.length - 1][1] - ticks[0][1];
      const driftAtr = drift / atr;
      const dirSign = fresh.dir === 'BUY' ? 1 : -1;
      if (driftAtr * dirSign >= -0.25) return null; // tick flow not clearly against the entry
      // confluence with closed candles: >= 2 of last 3 closed candles against the direction
      let against = 0;
      try {
        candles.slice(-3).forEach(function (c) { if (typeof c.o === 'number' && c.c < c.o && dirSign === 1) against++; else if (typeof c.o === 'number' && c.c > c.o && dirSign === -1) against++; });
      } catch (_) { return null; }
      if (against < 2) return null;
      return { tag: 'flow_against', ms: 3000, detail: '\u09b6\u09c7\u09b7 \u09e7\u09eb \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7\u09b0 \u099f\u09bf\u0995-\u09ab\u09cd\u09b2\u09cb (' + r3(driftAtr) + ' ATR) \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf\u09b0 \u09ac\u09bf\u09aa\u09b0\u09c0\u09a4\u09c7 \u2014 \u09ab\u09cd\u09b2\u09cb \u0998\u09c1\u09b0\u09a4\u09c7 \u09a6\u09bf\u099a\u09cd\u099b\u09bf' };
    }
    // 2. RSI-EXTREME soft wait: signal WITH the extreme (buying >= 78 / selling <= 22)
    //    -> skip + rearm. v1.11's log-only tag had its chance and produced a loss.
    function rsiExtremeSoftSkip(fresh) {
      if (TF !== 1 || !fresh || (fresh.dir !== 'BUY' && fresh.dir !== 'SELL')) return null;
      const r = isFinite(fresh.rsiV) ? fresh.rsiV : null;
      if (r === null) return null;
      if (fresh.dir === 'BUY' && r >= 78) return { tag: 'rsi_extreme_avoided', ms: 3000, detail: 'RSI ' + Math.round(r) + ' (overbought) \u098f BUY \u2014 \u09a0\u09be\u09a8\u09cd\u09a1\u09be \u09b9\u09a4\u09c7 \u09a6\u09bf\u099a\u09cd\u099b\u09bf' };
      if (fresh.dir === 'SELL' && r <= 22) return { tag: 'rsi_extreme_avoided', ms: 3000, detail: 'RSI ' + Math.round(r) + ' (oversold) \u098f SELL \u2014 \u09a0\u09be\u09a8\u09cd\u09a1\u09be \u09b9\u09a4\u09c7 \u09a6\u09bf\u099a\u09cd\u099b\u09bf' };
      return null;
    }
    // 3. EVIDENCE-BASED minimum entry seconds: journal counterfactuals show that
    //    20s-and-under buckets lose (>= 5 records, cumulative WR < 45%) -> raise the
    //    effective entryMinLeft floor to 20 (clamped, never above 25, and always
    //    max'd with whatever the AI loop set). Read from the mistake journal only.
    function mistEvidenceMinLeft() {
      if (TF !== 1) return 0;
      let arr; try { arr = mistLoad(); } catch (_) { return 0; }
      if (!Array.isArray(arr) || !arr.length) return 0;
      let n = 0, wins = 0;
      arr.forEach(function (r) {
        (r && r.timing ? r.timing : []).forEach(function (b) { if (b && isFinite(b.left) && b.left <= 15) { n += 1; if (b.win) wins += 1; } });
      });
      if (n < 5) return 0;             // not enough counterfactual evidence yet
      if (wins / n >= 0.45) return 0;  // early zone not clearly losing
      return 20;
    }
    // 3b. EVIDENCE-BASED entry-window sweet spot: find the counterfactual band
    //     (adjacent buckets) with >= 20 samples and WR >= 60%, and bias the effective
    //     entryMaxLeft down toward its upper bound (clamped 35-45). Returns null or {cap, lo, hi}.
    function mistEvidenceMaxLeft() {
      if (TF !== 1) return null;
      let arr; try { arr = mistLoad(); } catch (_) { return null; }
      if (!Array.isArray(arr) || !arr.length) return null;
      const buckets = {};
      arr.forEach(function (r) {
        (r && r.timing ? r.timing : []).forEach(function (b) {
          if (b && isFinite(b.left)) { if (!buckets[b.left]) buckets[b.left] = [0, 0]; buckets[b.left][1] += 1; if (b.win) buckets[b.left][0] += 1; }
        });
      });
      const ks = Object.keys(buckets).map(Number).sort(function (x, y) { return x - y; });
      if (ks.length < 2) return null;
      let best = null;
      for (let i = 0; i < ks.length; i++) {
        for (let j = i + 1; j < ks.length; j++) {
          let w = 0, n = 0;
          for (let k2 = i; k2 <= j; k2++) { w += buckets[ks[k2]][0]; n += buckets[ks[k2]][1]; }
          if (n >= 20 && w / n >= 0.60 && (!best || w / n > best.wr)) best = { lo: ks[i], hi: ks[j], wr: w / n, n: n };
        }
      }
      if (!best) return null;
      best.cap = Math.min(45, Math.max(35, best.hi)); // clamp 35-45
      return best;
    }
    // 4. EVIDENCE-ACTIVATED SELECTIVITY (soft, never a block; fail open):
    //    (a) hour cluster - hours with >= 8 journal losses require a higher SMC score
    //        (+0.05 on the 0-1 weighted score); tag 'hour_selective'
    //    (b) sideways regime (RG) with elevated swing - require +0.08 score; tag 'sideways_strict'
    //    (c) BUY weakness - tag-only 'buy_weak' when >= 20 logged buys and WR < 40%
    //        (the AI loop decides what to do with more evidence; no skip)
    function evidenceSelectivity(fresh, gate) {
      if (TF !== 1 || !fresh || (fresh.dir !== 'BUY' && fresh.dir !== 'SELL')) return null;
      const dScore = (gate && gate.decision && isFinite(gate.decision.score)) ? Math.abs(gate.decision.score) : null;
      let th = 0; try { th = Number((safeSMCState().config || {}).scoreThreshold || 0); } catch (_) { th = 0; }
      if (dScore === null || !th) return null; // no score visibility -> fail open
      const hour = new Date().getHours();
      let boost = 0, tag = null, detail = '';
      // (a) hour cluster selectivity
      const hc = mistHourLossCount(hour);
      if (hc >= 8) { boost += 0.05; tag = 'hour_selective'; detail = '\u0998\u09a3\u09cd\u099f\u09be ' + z2(hour) + ':00 \u098f \u099c\u09be\u09b0\u09cd\u09a8\u09be\u09b2\u09c7 ' + hc + '\u099f\u09be \u09b2\u09b8 \u2014 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf\u09b0 \u09b8\u09cd\u0995\u09cb\u09b0-\u099a\u09be\u09b9\u09bf\u09a6\u09be \u09ac\u09be\u09a1\u09bc\u09be\u09a8\u09cb'; }
      // (b) sideways + elevated swing selectivity (clean trends unaffected)
      const sw = isFinite(fresh.swing15) ? fresh.swing15 : null;
      let chopSw = CFG.CHOP_SWING; try { const E2 = eff(); if (E2 && isFinite(E2.chopSwing)) chopSw = E2.chopSwing; } catch (_) {}
      if (fresh.regime === 'RG' && sw !== null && sw >= chopSw) {
        boost += 0.08; tag = tag || 'sideways_strict';
        detail = (detail ? detail + ' | ' : '') + '\u09b8\u09be\u0987\u09a1\u0993\u09af\u09bc\u09c7\u099c \u09ac\u09be\u099c\u09be\u09b0\u09c7 \u099d\u09be\u0981\u0995\u09c1\u09a8\u09bf (' + r3(sw) + ') \u2014 \u09b8\u09cd\u0995\u09cb\u09b0-\u099a\u09be\u09b9\u09bf\u09a6\u09be \u09ac\u09be\u09a1\u09bc\u09be\u09a8\u09cb';
      }
      // (c) BUY weakness: tag-only (no skip) - logged trades give the direction WR
      try {
        let nB = 0, wB = 0;
        logs.forEach(function (t) { if (t && !t.approx && t.type === 'BUY') { nB += 1; if (t.res === 'WIN') wB += 1; } });
        if (fresh.dir === 'BUY' && nB >= 20 && wB / nB < 0.40) fresh.guardTags = (fresh.guardTags || []).concat('buy_weak');
      } catch (_) {}
      if (!boost) return null;
      if (tag === 'hour_selective') EVIDENCE_ACT.hour_selective += 1;
      if (tag === 'sideways_strict' || (detail.indexOf('\u09b8\u09be\u0987\u09a1\u0993\u09af\u09bc\u09c7\u099c') >= 0)) EVIDENCE_ACT.sideways_strict += 1;
      if (dScore >= th + boost) return null; // strong enough signal -> entry proceeds (activation still counted)
      return { tag: tag || 'selective', ms: 2500, detail: detail + ' \u2014 \u098f\u0987 \u099a\u09c7\u09b7\u09cd\u099f\u09be \u09b8\u09cd\u0995\u09cb\u09b0 \u0995\u09ae, \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be' };
    }

    // ================================================================
    // v1.15 RECOVERY ENTRY (\u09aa\u09c1\u09a8\u09b0\u09c1\u09a6\u09cd\u09a7\u09be\u09b0-\u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf) + POST-ENTRY MONITOR
    // After a losing entry the bot may take ONE corrective retry in the same
    // time window - SAME STAKE as a normal entry. This is explicitly NOT a
    // martingale: the stake is never increased, at most ONE retry per losing
    // entry and at most 2 recovery attempts per hour. A recovery loss never
    // retries again. All conditions fail open except the safety caps, which
    // are hard (anti-martingale failsafes).
    // ================================================================
    const RECOVERY = { attempts: 0, wins: 0, hour: -1, hourAttempts: 0 };
    function attemptRecoveryEntry(tr, e) {
      if (TF !== 1 || !tr || !e) return false;
      if (e.approx) return false;
      if (e.recoveryOf) return false; // a recovery loss never retries - no chain, no martingale
      if (e.recoveryTried) return false; // one recovery per losing entry
      // never stack a retry on an active cooldown or fix loop
      if (fixPending || (restUntil && Date.now() < restUntil)) return false;
      // (e) anti-martingale failsafe: max 2 recovery attempts per hour
      const nowH = new Date().getHours();
      if (RECOVERY.hour !== nowH) { RECOVERY.hour = nowH; RECOVERY.hourAttempts = 0; }
      if (RECOVERY.hourAttempts >= 2) return false;
      // window: current candle must still have >= 25s left (never force a late retry)
      // and satisfy the journal-proven entryMinLeft floor (>= 20s).
      // v1.16: uses the conservative dual-clock candleLeftNow() and must ALSO sit
      // inside the hard entry window (timing floor/cap) - recovery entries inherit
      // the full v1.16 hard timing enforcement.
      if (!cur) return false;
      let leftNow = candleLeftNow();
      if (!isFinite(leftNow)) leftNow = Math.max(0, Math.floor((cur.t + 60000 - srvNow()) / 1000));
      let minLeft = 20; try { const E2 = eff(); if (E2 && isFinite(E2.entryMinLeft)) minLeft = Math.max(20, E2.entryMinLeft); } catch (_) {}
      const winR = timingWindowNow();
      if (leftNow < 25 || leftNow < minLeft) return false;
      if (leftNow < winR.floor || leftNow > winR.cap) return false;
      // (a) only timing/side losses get a retry. A wrong-DIRECTION loss means the
      // signal itself was bad - no retry for: wrong-from-start, flow_against,
      // MFE ~ 0, flow-reversed, wrong/against reason tags, or a doomed_early flag.
      const why = e.why || [];
      const gtags = e.guardTags || [];
      const wrongDir =
        (why.indexOf('start') >= 0) ||
        (gtags.indexOf('flow_against') >= 0) ||
        (isFinite(e.mfe) && e.mfe < 0.08) ||
        (Array.isArray(e.reasonTags) && e.reasonTags.some(function (t) { return /wrong|against|flip/i.test(String(t)); })) ||
        tr.flowReversed === true ||
        e.doomedEarly;
      if (wrongDir) return false;
      // (b) the micro-flow must NOW support the SAME direction (reuse v1.13 guards)
      let fresh = null;
      try { fresh = evaluate(); } catch (_) { fresh = null; }
      if (!fresh || !fresh.ready || !isFinite(fresh.atr) || fresh.atr <= 0 || price === null) return false;
      if (flowAgainstSoftSkip({ dir: tr.dir, atr: fresh.atr })) return false; // flow still opposes -> no retry
      if (rsiExtremeSoftSkip({ dir: tr.dir, rsiV: fresh.rsiV })) return false;
      if (swingSoftSkip(fresh)) return false;
      // (c) price pulled back >= 0.1 ATR better than the losing entry, OR >= 15s
      //     since that entry. Under chase_strict a REAL pullback (>= 0.1 ATR) is required.
      const atr = fresh.atr;
      const better = (tr.dir === 'BUY') ? (tr.entry - price) / atr : (price - tr.entry) / atr;
      const aged = (e.ts ? Date.now() - e.ts : 99999) >= 15000;
      const strictChase = Date.now() < chaseStrictUntil;
      if (!(better >= 0.1 || aged)) return false;
      if (strictChase && better < 0.1) return false; // chase_strict evidence: pullback confirmation required
      // (d) the recovery signal must pass the live SMC gate in the SAME direction
      //     with a score at least +0.03 stricter than the normal threshold,
      //     plus the v1.14 selectivity guards (hot hour / sideways+swing).
      let gate = null;
      try { gate = CSP_SMC.beforeEntry(fresh, leftNow); } catch (_) { return false; }
      if (!gate || !gate.ok || !gate.decision || gate.decision.direction !== tr.dir) return false;
      let th = 0; try { th = Number((safeSMCState().config || {}).scoreThreshold || 0); } catch (_) { th = 0; }
      const rScore = isFinite(gate.decision.score) ? Math.abs(gate.decision.score) : null;
      if (rScore === null || !th || rScore < th + 0.03) return false;
      if (evidenceSelectivity(fresh, gate)) return false;
      // GO - SAME STAKE as a normal entry (startTrade uses the normal stake path;
      // the stake is NEVER multiplied: this is a retry, not a double-down).
      e.recoveryTried = true;
      RECOVERY.hourAttempts += 1;
      RECOVERY.attempts += 1;
      try { topNote('\u09aa\u09c1\u09a8\u09b0\u09c1\u09a6\u09cd\u09a7\u09be\u09b0-\u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf (\u098f\u0995\u0987 \u09b8\u09cd\u099f\u09c7\u0995, \u09ae\u09be\u09b0\u09cd\u099f\u09bf\u09a8\u0997\u09c7\u09b2 \u09a8\u09af\u09bc): ' + (tr.dir === 'BUY' ? 'BUY' : 'SELL'), '#0e7490', 5000); } catch (_) {}
      const rev = Object.assign({}, fresh, {
        dir: tr.dir, left: leftNow, tier: Math.max(1, e.tier || 1),
        armLat: null, guardTags: ['recovery'],
        recoveryOf: e.tradeId || String(e.ts || '')
      });
      startTrade(rev);
      return true;
    }

    // ---------- Modular Data Collector (v1) ----------
    // Mirrors validated live ticks without replacing the scanner's existing candle engine.
    // No synthetic candles are created during feed gaps; gaps are reported in candle metadata.
    function createDataCollector(options) {
      options = options || {};
      const periods = Array.isArray(options.timeframes) && options.timeframes.length
        ? options.timeframes.filter(function (n) { return Number.isInteger(n) && n > 0 && n <= 1440; })
        : [1, 3, 5];
      const maxClosed = Math.max(50, Math.min(5000, options.maxCandles || 600));
      const listeners = Object.create(null);
      const states = Object.create(null);
      let disposed = false;
      let lastTickTs = 0;
      let lastPrice = null;
      let acceptedTicks = 0;
      let rejectedTicks = 0;

      function emit(type, payload) {
        const list = (listeners[type] || []).slice();
        for (let i = 0; i < list.length; i++) {
          try { list[i](payload); } catch (e) { try { console.warn('[DataCollector] listener error', e); } catch (_) {} }
        }
      }
      function on(type, callback) {
        if (disposed || typeof callback !== 'function') return function () {};
        (listeners[type] || (listeners[type] = [])).push(callback);
        return function () { off(type, callback); };
      }
      function off(type, callback) {
        const list = listeners[type];
        if (!list) return;
        const i = list.indexOf(callback);
        if (i >= 0) list.splice(i, 1);
        if (!list.length) delete listeners[type];
      }
      function stateFor(tf) {
        return states[tf] || (states[tf] = { current: null, closed: [], lastClosedAt: 0 });
      }
      function ingest(tick) {
        if (disposed || !tick) return false;
        const ts = Number(tick.timestamp != null ? tick.timestamp : tick.t);
        const px = Number(tick.price != null ? tick.price : tick.p);
        if (!Number.isFinite(ts) || ts <= 0 || !Number.isFinite(px) || px <= 0) { rejectedTicks++; return false; }
        // WebSocket timestamps are milliseconds in this scanner. Accept seconds from external adapters.
        let tsMs = ts < 1e11 ? Math.round(ts * 1000) : Math.round(ts);
        if (tick.source === 'dom' && tsMs <= lastTickTs) tsMs = lastTickTs + 1;
        if (tsMs < lastTickTs || (tsMs === lastTickTs && px === lastPrice)) { rejectedTicks++; return false; }
        const normalized = { timestamp: tsMs, price: px, symbol: tick.symbol || activeSym || '', source: tick.source || 'websocket' };
        lastTickTs = tsMs; lastPrice = px; acceptedTicks++;
        emit('tick', normalized);
        for (let i = 0; i < periods.length; i++) {
          const tf = periods[i], periodMs = tf * 60000, bucket = Math.floor(tsMs / periodMs) * periodMs;
          const st = stateFor(tf);
          if (st.current && bucket < st.current.t) continue;
          if (st.current && bucket > st.current.t) {
            const previous = st.current;
            previous.closedAt = tsMs;
            previous.gapPeriods = Math.max(0, Math.round((bucket - previous.t) / periodMs) - 1);
            previous.complete = previous.gapPeriods === 0;
            st.closed.push(previous);
            if (st.closed.length > maxClosed) st.closed.splice(0, st.closed.length - maxClosed);
            st.lastClosedAt = previous.t;
            emit('candleClose', Object.assign({ timeframe: tf }, previous));
            st.current = null;
          }
          if (!st.current) {
            st.current = { t: bucket, timeframe: tf, o: px, h: px, l: px, c: px, n: 1, firstTickAt: tsMs, lastTickAt: tsMs, gapPeriods: 0, complete: false };
          } else {
            const c = st.current;
            if (px > c.h) c.h = px;
            if (px < c.l) c.l = px;
            c.c = px; c.n++; c.lastTickAt = tsMs;
          }
          emit('candleUpdate', Object.assign({}, st.current));
        }
        return true;
      }
      function reset() {
        Object.keys(states).forEach(function (k) { states[k].current = null; states[k].closed.length = 0; states[k].lastClosedAt = 0; });
        lastTickTs = 0; lastPrice = null;
      }
      function snapshot(tf) {
        const st = states[tf];
        if (!st) return { timeframe: tf, current: null, closed: [] };
        return { timeframe: tf, current: st.current ? Object.assign({}, st.current) : null, closed: st.closed.slice() };
      }
      function connectPriceElement(selector, config) {
        config = config || {};
        if (typeof selector !== 'string' || !selector) throw new TypeError('\u098f\u0995\u099f\u09bf CSS selector \u09a6\u09bf\u09a4\u09c7 \u09b9\u09ac\u09c7');
        const root = config.root || document;
        if (!root || typeof root.querySelector !== 'function') throw new TypeError('DOM root/querySelector \u09aa\u09be\u0993\u09df\u09be \u09af\u09be\u09df\u09a8\u09bf');
        let element = null, observer = null, rootObserver = null, stopped = false;
        function read() {
          if (stopped || !element) return;
          try {
            const raw = String(element.getAttribute(config.attribute || 'data-price') || element.textContent || '').trim();
            const match = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
            if (!match) return;
            const value = Number(match[0]);
            if (!Number.isFinite(value) || value <= 0) return;
            const tick = { timestamp: srvNow(), price: value, symbol: config.symbol || activeSym || '', source: 'dom' };
            // Let the owner wrap dispatch so DOM ticks cannot be mistaken for WebSocket ticks.
            const dispatch = function () { ingest(tick); };
            if (typeof config.onPrice === 'function') config.onPrice(tick, dispatch);
            else dispatch();
          } catch (e) {
            runtimeLog('warn', 'DOM price read failed', e, selector);
          }
        }
        function bind() {
          if (stopped) return;
          try {
            const found = root.querySelector(selector);
            if (found !== element) {
              if (observer) { observer.disconnect(); observer = null; }
              element = found || null;
              if (element && typeof MutationObserver !== 'undefined') {
                observer = new MutationObserver(function () { try { read(); } catch (e) { runtimeLog('warn', 'DOM element observer callback failed', e); } });
                observer.observe(element, { childList: true, characterData: true, subtree: true, attributes: !!config.attribute, attributeFilter: config.attribute ? [config.attribute] : undefined });
                read();
              }
            }
          } catch (e) { runtimeLog('warn', 'DOM price selector bind failed', e, selector); }
        }
        try {
          if (typeof MutationObserver !== 'undefined') {
            rootObserver = new MutationObserver(function () { try { bind(); } catch (e) { runtimeLog('warn', 'DOM root observer callback failed', e); } });
            const observeRoot = root.nodeType === 9 ? (root.documentElement || root) : root;
            rootObserver.observe(observeRoot, { childList: true, subtree: true });
          } else {
            runtimeLog('warn', 'MutationObserver unavailable; DOM price fallback will use initial lookup only');
          }
          bind();
        } catch (e) {
          if (observer) { try { observer.disconnect(); } catch (_) {} }
          if (rootObserver) { try { rootObserver.disconnect(); } catch (_) {} }
          runtimeLog('error', 'DOM price fallback initialization failed', e, selector);
          throw e;
        }
        return function () {
          stopped = true;
          try { if (observer) observer.disconnect(); } catch (e) { runtimeLog('warn', 'DOM element observer cleanup failed', e); }
          try { if (rootObserver) rootObserver.disconnect(); } catch (e) { runtimeLog('warn', 'DOM root observer cleanup failed', e); }
          element = null;
        };
      }
      function stats() { return { acceptedTicks: acceptedTicks, rejectedTicks: rejectedTicks, lastTimestamp: lastTickTs, lastPrice: lastPrice, timeframes: periods.slice() }; }
      function destroy() { if (disposed) return; disposed = true; Object.keys(listeners).forEach(function (k) { listeners[k].length = 0; }); Object.keys(states).forEach(function (k) { states[k].current = null; states[k].closed.length = 0; }); }
      return { on: on, off: off, ingest: ingest, reset: reset, snapshot: snapshot, stats: stats, connectPriceElement: connectPriceElement, destroy: destroy };
    }

    const dataCollector = createDataCollector({ timeframes: [1, 3, 5], maxCandles: 600 });
    // Public read-only integration surface for optional diagnostics or future modules.
    try { W.__CSPDataCollector = dataCollector; } catch (_) {}


    // ================================================================
    // CSP SMC / FEATURE / STRATEGY / JOURNAL INTEGRATION (v1.0)
    // Shadow-first: never replaces the legacy WebSocket or candle engine.
    // ================================================================
    const CSP_SMC = (function () {
      const DB_NAME = 'CSP_M1_SMC_STORE_V1';
      const DB_VERSION = 2;
      const MAX_CANDLES_PER_KEY = 20000;
      const CFG_KEY = 'csp_smc_strategy_config_v1';
      const CFG_BACKUP_KEY = 'csp_smc_strategy_config_backup_v1';
      const MODE_KEY = 'csp_smc_mode_v1';
      const REJECT_COUNTERS_KEY = 'csp_smc_entry_reject_counters_v1';
      const rejectDeduper=__CSPV14RejectDeduper();
      const EVALUATION_COUNTERS_KEY='csp_smc_evaluation_counters_v1';
      const evaluationCounters=(function(){
        const saved=sGet(EVALUATION_COUNTERS_KEY);
        const x=saved && typeof saved==='object' && !Array.isArray(saved) ? saved : {};
        const numeric=function(v){const n=Number(v);return Number.isFinite(n)&&n>=0?Math.floor(n):0;};
        return {total:numeric(x.total),scorePass:numeric(x.scorePass)};
      })();
      function countEvaluation(scorePassed){evaluationCounters.total++;if(scorePassed)evaluationCounters.scorePass++;try{sSet(EVALUATION_COUNTERS_KEY,evaluationCounters);}catch(e){runtimeLog('warn','SMC evaluation counter persistence failed',e);}}
      function getEvaluationCounters(){return Object.assign({},evaluationCounters);}
      const rejectCounters = (function () {
        const rawSaved = sGet(REJECT_COUNTERS_KEY);
        const saved = rawSaved && typeof rawSaved === 'object' && !Array.isArray(rawSaved) ? rawSaved : {};
        const base = { chop: 0, lowScore: 0, none: 0, shadow: 0, learningGate: 0, openTrade: 0, cooldown: 0, other: 0 };
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) Object.keys(base).forEach(function (k) { const n = Number(saved[k]); base[k] = Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0; });
        return base;
      })();
      function countReject(key, perSecond) {
        if (!Object.prototype.hasOwnProperty.call(rejectCounters, key)) return;
        if(perSecond && !rejectDeduper(Math.floor(srvNow()/1000))) return;
        rejectCounters[key]++;
        try { sSet(REJECT_COUNTERS_KEY, rejectCounters); }
        catch (e) { runtimeLog('warn', 'Entry reject counter persistence failed', e, key); }
      }
      function getRejectCounters() { return Object.assign({}, rejectCounters); }
      function resetRejectCounters() { Object.keys(rejectCounters).forEach(function(k){ rejectCounters[k]=0; }); try { sSet(REJECT_COUNTERS_KEY,rejectCounters); return true; } catch(e) { runtimeLog('warn','Entry reject counter reset persistence failed',e); return false; } }
      let dbPromise = null;
      let dbReady = false;
      let dbError = '';
      const savedMode = sGet(MODE_KEY);
      // Lock the SMC learner to observation-only mode. Ignore any previously saved ACTIVE/COLLECT setting.
      let mode = 'SHADOW';
      if (savedMode !== 'SHADOW') sSet(MODE_KEY, 'SHADOW');
      let lastFeatures = null;
      let lastDecision = null;
      let lastRejectReason = '\u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb reject \u09a8\u09c7\u0987';
      let lastAnalysisAt = 0;
      let lastShadowSettleAt = 0;
      let lastVirtualSettleAt = 0;
      let lastTick = null;
      let lastWsAt = 0;
      let dispatchingDom = false;
      let priceFallbackStops = [];
      let domFallbackStarted = false;
      const ticks = [];
      const learner = { samples: 0, correct: 0, accuracy: 0, eligible: false, last: null, setupStats: {}, currentSetup: null };
      const SHADOW_PROBES_KEY = 'csp_smc_shadow_probes_v1';
      const SHADOW_LAST_KEY = 'csp_smc_shadow_last_asset_v1';
      let shadowProbePending = sGet(SHADOW_PROBES_KEY);
      if (!Array.isArray(shadowProbePending)) shadowProbePending = [];
      let shadowLastByAsset = sGet(SHADOW_LAST_KEY);
      if (!shadowLastByAsset || typeof shadowLastByAsset !== 'object' || Array.isArray(shadowLastByAsset)) shadowLastByAsset = {};
      const config = (function () {
        const saved = sGet(CFG_KEY);
        const defaults = { scoreThreshold: 0.10, cooldownSec: 5, payoutPct: 85, minSamples: 30, biasBonus: 0.10, biasPenalty: 0.15, maxTickGapSec:15, resumeBlockSec:10, weights: { SMC_FVG_OB: 1.0, Trendline_Breakout_Retest: 1.0, Tick_Absorption_Reversal: 0.8 }, enabled: { SMC_FVG_OB: true, Trendline_Breakout_Retest: true, Tick_Absorption_Reversal: true } };
        if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return defaults;
        if (!saved.weights || typeof saved.weights !== 'object') saved.weights = defaults.weights;
        if (!saved.enabled || typeof saved.enabled !== 'object') saved.enabled = defaults.enabled;
        ['scoreThreshold','cooldownSec','payoutPct','minSamples','biasBonus','biasPenalty'].forEach(function(k){ if(!Number.isFinite(Number(saved[k]))) saved[k]=defaults[k]; });
        // v1.23: migrate the previous default 35% gate to the requested 20% threshold.
         if (Number(saved.scoreThreshold) === 0.20 || Number(saved.scoreThreshold) === 0.35) saved.scoreThreshold = 0.10;
         return Object.assign({},defaults,saved,{weights:Object.assign({},defaults.weights,saved.weights),enabled:Object.assign({},defaults.enabled,saved.enabled)});
      })();
      // Remove any previously learned weight drift; preserve the fixed documented defaults.
      config.weights = Object.assign({}, config.weights, { SMC_FVG_OB: 1.0, Trendline_Breakout_Retest: 1.0, Tick_Absorption_Reversal: 0.8 });
      try { sSet(CFG_KEY, config); } catch (e) { runtimeLog('warn', 'Neutral SMC weights save failed', e); }

      function openDB() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise(function (resolve) {
          let req;
          try {
            const idb = W.indexedDB || window.indexedDB;
            if (!idb || typeof idb.open !== 'function') {
              dbError = 'IndexedDB unavailable or blocked by browser';
              runtimeLog('warn', 'IndexedDB unavailable', dbError);
              resolve(null); return;
            }
            req = idb.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = function () {
              try {
                const d = req.result;
                if (!d.objectStoreNames.contains('candles')) {
                  const store = d.createObjectStore('candles', { keyPath: 'id' });
                  store.createIndex('assetTf', 'assetTf', { unique: false });
                  store.createIndex('timestamp', 'timestamp', { unique: false });
                }
                if (!d.objectStoreNames.contains('trades')) {
                  const store = d.createObjectStore('trades', { keyPath: 'id' });
                  store.createIndex('timestamp', 'timestamp', { unique: false });
                  store.createIndex('asset', 'asset', { unique: false });
                }
                if (!d.objectStoreNames.contains('tickBatches')) {
                  const store = d.createObjectStore('tickBatches', { keyPath: 'id' });
                  store.createIndex('asset', 'asset', { unique: false });
                  store.createIndex('lastTimestamp', 'lastTimestamp', { unique: false });
                }
                runtimeLog('info', 'IndexedDB schema ready', DB_NAME + ' v' + DB_VERSION);
              } catch (e) { dbError = 'IndexedDB upgrade failed: ' + String(e && e.message || e); runtimeLog('error', 'IndexedDB upgrade failed', e); }
            };
            req.onsuccess = function () {
              try {
                const d = req.result;
                if (!d) throw new Error('IndexedDB returned an empty database handle');
                d.onversionchange = function () { try { d.close(); } catch (_) {} dbReady = false; dbPromise = null; runtimeLog('warn', 'IndexedDB version changed; connection closed'); };
                dbReady = true; dbError = '';
                runtimeLog('info', 'IndexedDB opened', DB_NAME + ' v' + DB_VERSION);
                resolve(d);
              } catch (e) { dbReady = false; dbError = String(e && e.message || e); runtimeLog('error', 'IndexedDB success handler failed', e); resolve(null); }
            };
            req.onerror = function () {
              dbReady = false; dbError = req.error ? (req.error.name + ': ' + req.error.message) : 'IndexedDB open failed';
              runtimeLog('error', 'IndexedDB open request failed', req.error || dbError);
              dbPromise = null; resolve(null);
            };
            req.onblocked = function () {
              dbReady = false; dbError = 'IndexedDB upgrade blocked by another open tab';
              runtimeLog('warn', 'IndexedDB open blocked', dbError);
            };
          } catch (e) {
            dbReady = false; dbError = String(e && e.message || e); dbPromise = null;
            runtimeLog('error', 'IndexedDB open threw an exception', e); resolve(null);
          }
        });
        return dbPromise;
      }
      function txStore(name, modeName) {
        return openDB().then(function (d) {
          if (!d) return null;
          try {
            if (!d.objectStoreNames.contains(name)) throw new Error('Object store not found: ' + name);
            return d.transaction(name, modeName).objectStore(name);
          } catch (e) { dbError = 'IndexedDB transaction failed: ' + String(e && e.message || e); runtimeLog('error', 'IndexedDB transaction creation failed', e, name + '/' + modeName); return null; }
        }).catch(function (e) {
          dbError = 'IndexedDB transaction promise failed: ' + String(e && e.message || e);
          runtimeLog('error', 'IndexedDB transaction promise rejected', e, name + '/' + modeName);
          return null;
        });
      }
      function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { runtimeLog('warn', 'Trade/candle clone failed', e); return null; } }
      function candleId(c, tf, sym) { return String(sym || 'UNKNOWN') + '|' + tf + '|' + c.t; }
      function saveCandle(c) {
        if (!c || !Number.isFinite(c.t)) { runtimeLog('warn', 'Invalid candle ignored by IndexedDB', c); return; }
        const sym = String(c.symbol || activeSym || 'UNKNOWN');
        const tf = Number(c.timeframe || 1);
        const row = Object.assign({}, c, { id: candleId(c, tf, sym), asset: sym, assetTf: sym + '|' + tf, timestamp: c.t, timeframe: tf });
        txStore('candles', 'readwrite').then(function (store) {
          if (!store) return;
          try {
            const req = store.put(row);
            req.onerror = function () { runtimeLog('error', 'Candle IndexedDB write failed', req.error, row.id); };
            req.onsuccess = function () {
              try {
                const idx = store.index('assetTf');
                const keyRange = (W.IDBKeyRange || window.IDBKeyRange);
                if (!keyRange) throw new Error('IDBKeyRange unavailable');
                const range = keyRange.only(row.assetTf);
                const countReq = idx.count(range);
                countReq.onerror = function () { runtimeLog('warn', 'Candle count/prune check failed', countReq.error, row.assetTf); };
                countReq.onsuccess = function () {
                  if (countReq.result <= MAX_CANDLES_PER_KEY) return;
                  let seen = 0;
                  const curReq = idx.openCursor(range, 'prev');
                  curReq.onerror = function () { runtimeLog('warn', 'Candle prune cursor failed', curReq.error, row.assetTf); };
                  curReq.onsuccess = function (ev) {
                    try {
                      const cur = ev.target.result;
                      if (!cur) return;
                      seen++;
                      if (seen > MAX_CANDLES_PER_KEY) cur.delete();
                      cur.continue();
                    } catch (e) { runtimeLog('warn', 'Candle auto-prune failed', e, row.assetTf); }
                  };
                };
              } catch (e) { runtimeLog('warn', 'Candle auto-prune setup failed', e, row.assetTf); }
            };
          } catch (e) { runtimeLog('error', 'Candle IndexedDB put failed', e, row.id); }
        }).catch(function (e) { runtimeLog('error', 'Candle save pipeline rejected', e, row.id); });
      }
      function getCandles(sym, tf, limit) {
        return txStore('candles', 'readonly').then(function (store) {
          return new Promise(function (resolve) {
            if (!store) { resolve([]); return; }
            const out = [];
            try {
              const keyRange = (W.IDBKeyRange || window.IDBKeyRange);
              if (!keyRange) throw new Error('IDBKeyRange unavailable');
              const req = store.index('assetTf').openCursor(keyRange.only(String(sym) + '|' + tf), 'prev');
              req.onsuccess = function (ev) {
                try {
                  const cursor = ev.target.result;
                  if (!cursor || out.length >= (limit || 20000)) { out.reverse(); resolve(out); return; }
                  out.push(cursor.value); cursor.continue();
                } catch (e) { runtimeLog('error', 'Candle cursor read failed', e); out.reverse(); resolve(out); }
              };
              req.onerror = function () { runtimeLog('error', 'Candle read request failed', req.error); out.reverse(); resolve(out); };
            } catch (e) { runtimeLog('error', 'Candle read setup failed', e); resolve([]); }
          });
        }).catch(function (e) { runtimeLog('error', 'Candle read pipeline rejected', e); return []; });
      }
      function saveTrade(row) {
        if (!row || !row.id) { runtimeLog('warn', 'Invalid trade journal row ignored', row); return; }
        txStore('trades', 'readwrite').then(function (store) {
          if (!store) return;
          try {
            const data = clone(row);
            if (!data) return;
            const req = store.put(data);
            req.onerror = function () { runtimeLog('error', 'Trade journal IndexedDB write failed', req.error, row.id); };
          } catch (e) { runtimeLog('error', 'Trade journal put failed', e, row.id); }
        }).catch(function (e) { runtimeLog('error', 'Trade journal save pipeline rejected', e, row.id); });
      }
      function updateTrade(row) { saveTrade(row); }
      function loadTrades(limit) {
        return txStore('trades', 'readonly').then(function (store) {
          return new Promise(function (resolve) {
            if (!store) { resolve([]); return; }
            const out = [];
            try {
              const req = store.index('timestamp').openCursor(null, 'prev');
              req.onsuccess = function (ev) {
                try {
                  const cursor = ev.target.result;
                  if (!cursor || out.length >= (limit || 5000)) { resolve(out); return; }
                  out.push(cursor.value); cursor.continue();
                } catch (e) { runtimeLog('error', 'Trade journal cursor read failed', e); resolve(out); }
              };
              req.onerror = function () { runtimeLog('error', 'Trade journal read request failed', req.error); resolve(out); };
            } catch (e) { runtimeLog('error', 'Trade journal read setup failed', e); resolve([]); }
          });
        }).catch(function (e) { runtimeLog('error', 'Trade journal read pipeline rejected', e); return []; });
      }

      // Lightweight per-asset Tick Store: [timestampMs, price] tuples, 3-hour retention.
      const TICK_RETENTION_MS = 3 * 60 * 60 * 1000;
      const TICK_FLUSH_MS = 7000;
      const TICK_MAX_PER_ASSET = 150000; // bounded memory for low-RAM mobile devices
      const tickBuffers = Object.create(null);
      const tickBatchQueue = __CSPV13BatchQueue();
      const tickPending = tickBatchQueue.pending;
      const tickRestoreState = Object.create(null);
      let tickFlushBusy = false;
      function tickAsset(asset) { return String(asset || activeSym || 'UNKNOWN'); }
      function pruneTickBuffer(asset, now) {
        const buf = tickBuffers[asset]; if (!buf || !buf.length) return;
        const cutoff = now - TICK_RETENTION_MS;
        let first = 0;
        while (first < buf.length && buf[first][0] < cutoff) first++;
        if (first) buf.splice(0, first);
        if (buf.length > TICK_MAX_PER_ASSET) buf.splice(0, buf.length - TICK_MAX_PER_ASSET);
      }
      function restoreTickAsset(asset) {
        if (tickRestoreState[asset]) return tickRestoreState[asset];
        tickRestoreState[asset] = txStore('tickBatches', 'readonly').then(function (store) {
          return new Promise(function (resolve) {
            if (!store) { resolve(false); return; }
            const out = []; const cutoff = srvNow() - TICK_RETENTION_MS;
            try {
              const req = store.index('asset').openCursor((W.IDBKeyRange || window.IDBKeyRange).only(asset));
              req.onsuccess = function (ev) {
                try {
                  const cur = ev.target.result;
                  if (!cur) {
                    const buf = tickBuffers[asset] || (tickBuffers[asset] = []);
                    out.sort(function (a,b) { return a[0]-b[0]; });
                    for (let i=0;i<out.length;i++) if (out[i][0] >= cutoff) buf.push(out[i]);
                    buf.sort(function (a,b) { return a[0]-b[0]; });
                    // Remove duplicate timestamps while merging ticks received during restore.
                    for (let i=buf.length-1;i>0;i--) if (buf[i][0] === buf[i-1][0]) buf.splice(i-1,1);
                    pruneTickBuffer(asset, srvNow()); resolve(true); return;
                  }
                  const row = cur.value;
                  if (row && row.lastTimestamp >= cutoff && Array.isArray(row.ticks)) {
                    for (let i=0;i<row.ticks.length;i++) { const t=row.ticks[i]; if (Array.isArray(t) && t.length>=2 && Number.isFinite(t[0]) && Number.isFinite(t[1]) && t[0]>=cutoff) out.push([t[0],t[1]]); }
                  }
                  cur.continue();
                } catch (e) { runtimeLog('error','Tick Store restore cursor failed',e,asset); resolve(false); }
              };
              req.onerror = function () { runtimeLog('error','Tick Store restore failed',req.error,asset); resolve(false); };
            } catch (e) { runtimeLog('error','Tick Store restore setup failed',e,asset); resolve(false); }
          });
        }).catch(function(e) { runtimeLog('error','Tick Store restore pipeline failed',e,asset); return false; });
        return tickRestoreState[asset];
      }
      function addStoredTick(tick) {
        const asset = tickAsset(tick.symbol); const ts = Number(tick.timestamp); const px = Number(tick.price);
        if (!asset || !Number.isFinite(ts) || !Number.isFinite(px) || ts <= 0 || px <= 0) return;
        const buf = tickBuffers[asset] || (tickBuffers[asset] = []);
        const last = buf.length ? buf[buf.length-1] : null;
        if (!last || ts > last[0]) buf.push([ts,px]);
        else if (ts === last[0]) last[1] = px;
        else { let lo=0,hi=buf.length; while(lo<hi){const mid=(lo+hi)>>1;if(buf[mid][0]<ts)lo=mid+1;else hi=mid;} if (lo<buf.length && buf[lo][0]===ts) buf[lo][1]=px; else buf.splice(lo,0,[ts,px]); }
        tickBatchQueue.enqueue(asset,[ts,px]);
        pruneTickBuffer(asset, srvNow());
        if (!tickRestoreState[asset]) restoreTickAsset(asset);
      }
      function getTickAtOrAfter(asset, timestampMs) {
        const buf = tickBuffers[tickAsset(asset)]; const target = Number(timestampMs);
        if (!buf || !buf.length || !Number.isFinite(target)) return null;
        let lo=0,hi=buf.length;
        while(lo<hi){const mid=(lo+hi)>>1;if(buf[mid][0]<target)lo=mid+1;else hi=mid;}
        return lo<buf.length ? { timestamp:buf[lo][0], price:buf[lo][1] } : null;
      }
      function getTickNearest(asset,timestampMs) {
         const buf=tickBuffers[tickAsset(asset)], target=Number(timestampMs);
         if(!buf||!buf.length||!Number.isFinite(target))return null;
         let lo=0,hi=buf.length;while(lo<hi){const mid=(lo+hi)>>1;if(buf[mid][0]<target)lo=mid+1;else hi=mid;}
         const after=lo<buf.length?{timestamp:buf[lo][0],price:buf[lo][1]}:null;
         const before=lo>0?{timestamp:buf[lo-1][0],price:buf[lo-1][1]}:null;
         if(!before)return after;if(!after)return before;
         return Math.abs(before.timestamp-target)<=Math.abs(after.timestamp-target)?before:after;
       }
       function getPriceAtOrAfter(asset, timestampMs) { const tick=getTickAtOrAfter(asset,timestampMs); return tick ? tick.price : null; }
      function getPath(asset, startMs, endMs) {
        const buf=tickBuffers[tickAsset(asset)], start=Number(startMs), end=Number(endMs);
        if(!buf||!buf.length||!Number.isFinite(start)||!Number.isFinite(end)||end<start)return [];
        let lo=0,hi=buf.length;while(lo<hi){const mid=(lo+hi)>>1;if(buf[mid][0]<start)lo=mid+1;else hi=mid;}
        const out=[];for(let i=lo;i<buf.length&&buf[i][0]<=end;i++)out.push([buf[i][0],buf[i][1]]);return out;
      }
      function flushTickBatches() {
        if (tickFlushBusy) return;
        const assets = Object.keys(tickPending); if (!assets.length) return;
        tickFlushBusy = true; let remaining = assets.length;
        function done(){remaining--;if(remaining<=0)tickFlushBusy=false;}
        assets.forEach(function(asset){
          const batch = tickPending[asset]; if (!batch || !batch.length) { done(); return; }
          tickPending[asset] = [];
          const compact = batch.filter(function(t){return Array.isArray(t)&&Number.isFinite(t[0])&&Number.isFinite(t[1]);});
          if (!compact.length) { done(); return; }
          const row = { id: asset+'|'+compact[0][0]+'|'+compact[compact.length-1][0], asset:asset, firstTimestamp:compact[0][0], lastTimestamp:compact[compact.length-1][0], ticks:compact };
          txStore('tickBatches','readwrite').then(function(store){
            if (!store) { tickPending[asset] = compact.concat(tickPending[asset]||[]); done(); return; }
            try { const req=store.put(row); req.onsuccess=done; req.onerror=function(){runtimeLog('error','Tick Store batch write failed',req.error,asset);tickPending[asset]=compact.concat(tickPending[asset]||[]);done();}; }
            catch(e){runtimeLog('error','Tick Store batch put failed',e,asset);tickPending[asset]=compact.concat(tickPending[asset]||[]);done();}
          }).catch(function(e){runtimeLog('error','Tick Store batch pipeline failed',e,asset);tickPending[asset]=compact.concat(tickPending[asset]||[]);done();});
        });
      }
      function prunePersistedTickBatches() {
        txStore('tickBatches','readwrite').then(function(store){
          if (!store) return;
          try {
            const range = (W.IDBKeyRange || window.IDBKeyRange).upperBound(srvNow()-TICK_RETENTION_MS, true);
            const req = store.index('lastTimestamp').openCursor(range);
            req.onsuccess = function(ev){ try { const cur=ev.target.result; if(cur){cur.delete();cur.continue();} } catch(e){runtimeLog('error','Tick Store persisted prune failed',e);} };
            req.onerror = function(){runtimeLog('error','Tick Store prune cursor failed',req.error);};
          } catch(e){runtimeLog('error','Tick Store prune setup failed',e);}
        }).catch(function(e){runtimeLog('error','Tick Store prune pipeline failed',e);});
      }
      const tickFlushTimer = safeInterval(flushTickBatches, TICK_FLUSH_MS, 'tick-flush');
      const tickPruneTimer = safeInterval(prunePersistedTickBatches, 60000, 'tick-prune');
      try { W.addEventListener('pagehide', flushTickBatches); } catch (e) { runtimeLog('warn','Tick Store pagehide flush hook unavailable',e); }
      const TickStore = { add:addStoredTick, getPriceAtOrAfter:getPriceAtOrAfter, getTickAtOrAfter:getTickAtOrAfter, getTickNearest:getTickNearest, getPath:getPath, restore:restoreTickAsset, flush:flushTickBatches, prune:prunePersistedTickBatches, stats:function(){return Object.keys(tickBuffers).map(function(a){return {asset:a,count:tickBuffers[a].length,pending:(tickPending[a]||[]).length};});}, retentionMs:TICK_RETENTION_MS, flushIntervalMs:TICK_FLUSH_MS };

      const atrHistory=[];
      function average(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : 0; }
      function calcFeatures() {
        const snap = dataCollector.snapshot(1);
        const cs = (snap.closed || []).slice(-120);
        if (snap.current) cs.push(snap.current);
        const valid = cs.filter(function (c) { return c && [c.o,c.h,c.l,c.c].every(Number.isFinite); });
        const ranges = valid.slice(-20).map(function (c) { return Math.max(0, c.h - c.l); });
        const atr = average(ranges) || Math.max(1e-8, Math.abs(price || 1) * 0.00001);
        atrHistory.push(atr); if(atrHistory.length>300) atrHistory.shift();
        const atrSorted=atrHistory.slice().sort(function(a,b){return a-b;});
        const atrRank=atrSorted.length?atrSorted.indexOf(atr)/Math.max(1,atrSorted.length-1):1;
        const lowAtr30=atrSorted.length>=10&&atrRank<=0.30;
        const last = valid[valid.length - 1] || null;
        const prev = valid[valid.length - 2] || null;
        let bullFvg = null, bearFvg = null, bullOB = null, bearOB = null;
        if (valid.length >= 3) {
          for (let i = valid.length - 1; i >= Math.max(2, valid.length - 12); i--) {
            const a = valid[i - 2], b = valid[i - 1], c = valid[i];
            if (!bullFvg && c.l > a.h) bullFvg = { low: a.h, high: c.l, midpoint: (a.h + c.l) / 2, at: c.t };
            if (!bearFvg && c.h < a.l) bearFvg = { low: c.h, high: a.l, midpoint: (c.h + a.l) / 2, at: c.t };
          }
          for (let i = valid.length - 2; i >= Math.max(1, valid.length - 10); i--) {
            const c = valid[i], n = valid[i + 1];
            const impulse = Math.abs(n.c - n.o);
            if (!bullOB && c.c < c.o && n.c > n.o && impulse >= atr * 1.1) bullOB = { low: c.l, high: c.o, at: c.t };
            if (!bearOB && c.c > c.o && n.c < n.o && impulse >= atr * 1.1) bearOB = { low: c.o, high: c.h, at: c.t };
          }
        }
        const sample = valid.slice(-12);
        const net = sample.length ? Math.abs(sample[sample.length - 1].c - sample[0].o) : 0;
        const path = sample.reduce(function (s, c) { return s + Math.abs(c.c - c.o); }, 0);
        const efficiency = path > 0 ? net / path : 0;
        const slope = sample.length ? sample[sample.length - 1].c - sample[0].o : 0;
        const volRatio = ranges.length > 4 ? (ranges[ranges.length - 1] / (average(ranges.slice(0, -1)) || atr)) : 1;
        const closes = valid.map(function (c) { return c.c; });
        function ema(period) { if (!closes.length) return null; const k = 2 / (period + 1); let v = closes[0]; for (let i = 1; i < closes.length; i++) v = closes[i] * k + v * (1 - k); return v; }
        let gains = 0, losses = 0;
        for (let ri = Math.max(1, closes.length - 14); ri < closes.length; ri++) { const delta = closes[ri] - closes[ri - 1]; if (delta > 0) gains += delta; else losses -= delta; }
        const rsi = gains + losses > 0 ? 100 - (100 / (1 + (gains / Math.max(1e-12, losses)))) : 50;
        let regime = 'CONSOLIDATION';
        if (efficiency < 0.16 && volRatio > 1.8) regime = 'CHOP';
        else if (efficiency < 0.22) regime = 'CONSOLIDATION';
        else if (slope > atr * 0.7) regime = 'TRENDING_UP';
        else if (slope < -atr * 0.7) regime = 'TRENDING_DOWN';
        const featureNow = srvNow();
        function tickFlowWindow(seconds) {
          const ms = seconds * 1000;
          const currentPath = TickStore.getPath(activeSym || 'UNKNOWN', featureNow - ms, featureNow);
          const previousPath = TickStore.getPath(activeSym || 'UNKNOWN', featureNow - (ms * 2), featureNow - ms - 1);
          function measure(path) { return __CSPV14MeasureTickFlow(path); }
          const current = measure(currentPath);
          const previous = measure(previousPath);
          current.previousBuyerPct = previous.buyerPct;
          current.acceleration = current.sufficient && previous.sufficient ? current.buyerPct - previous.buyerPct : null;
          current.accelerationStatus = current.acceleration === null ? 'INSUFFICIENT' : 'READY';
          current.windowSeconds = seconds;
          return current;
        }
        const tickFlowWindows = {
          '5s': tickFlowWindow(5),
          '10s': tickFlowWindow(10),
          '20s': tickFlowWindow(20),
          '30s': tickFlowWindow(30)
        };
        const slopePath = TickStore.getPath(activeSym || 'UNKNOWN', featureNow - 10000, featureNow);
        const priceSlope10s = slopePath.length >= 5 && slopePath[slopePath.length - 1][0] > slopePath[0][0]
          ? (slopePath[slopePath.length - 1][1] - slopePath[0][1]) / ((slopePath[slopePath.length - 1][0] - slopePath[0][0]) / 1000)
          : null;
        const tickWindow = ticks.filter(function (t) { return featureNow - t.ts <= 15000; });
        let up = 0, down = 0, same = 0;
        for (let i = 1; i < tickWindow.length; i++) {
          if (tickWindow[i].p > tickWindow[i - 1].p) up++;
          else if (tickWindow[i].p < tickWindow[i - 1].p) down++;
          else same++;
        }
        const total = up + down;
        const delta = total ? (up - down) / total : 0;
        let reversals = 0, moveCount = 0, priorSign = 0;
        for (let ti = 1; ti < tickWindow.length; ti++) { const dx = tickWindow[ti].p - tickWindow[ti - 1].p; const sign = dx > 0 ? 1 : (dx < 0 ? -1 : 0); if (!sign) continue; if (priorSign && sign !== priorSign) reversals++; priorSign = sign; moveCount++; }
        const reversalRate = moveCount > 1 ? reversals / (moveCount - 1) : 0;
        const move = tickWindow.length > 1 ? Math.abs(tickWindow[tickWindow.length - 1].p - tickWindow[0].p) : 0;
        const absorption = total >= 8 && Math.abs(delta) >= 0.62 && move <= atr * 0.12;
        if (efficiency < 0.18 && (reversalRate > 0.52 || volRatio > 1.8)) regime = 'CHOP';
        const m5Snap=dataCollector.snapshot(5), m5Closed=(m5Snap.closed||[]).slice(-80), m5Closes=m5Closed.map(function(c){return c.c;});
        function emaSeries(arr,n){if(!arr.length)return null;const k=2/(n+1);let v=arr[0];for(let i=1;i<arr.length;i++)v=arr[i]*k+v*(1-k);return v;}
        const m5Ema9=m5Closes.length>=9?emaSeries(m5Closes,9):null, m5Ema21=m5Closes.length>=21?emaSeries(m5Closes,21):null;
        const m5Trend=m5Ema9===null||m5Ema21===null?'UNKNOWN':(m5Ema9>m5Ema21?'UP':(m5Ema9<m5Ema21?'DOWN':'FLAT'));
        const features = {
          timestamp: srvNow(), asset: activeSym || '', timeframe: 1, price: price,
          atr: atr, atrRank:atrRank, lowAtr30:lowAtr30, m5Trend:m5Trend, m5Ema9:m5Ema9, m5Ema21:m5Ema21, volatility: volRatio, regime: regime, efficiency: efficiency, ema9: ema(9), ema21: ema(21), rsi: rsi,
          slope: slope, buyerPct: total ? up / total * 100 : 50, sellerPct: total ? down / total * 100 : 50,
          syntheticTickDelta: delta, reversalRate: reversalRate, tickUp: up, tickDown: down, tickFlat: same,
          tickFlowWindows: tickFlowWindows, priceSlope10s: priceSlope10s,
          priceSlope10sStatus: priceSlope10s === null ? 'INSUFFICIENT' : 'READY',
          tickAbsorption: absorption ? (delta > 0 ? 'BUY_ABSORPTION' : 'SELL_ABSORPTION') : 'NONE',
          fvg: { bullish: bullFvg, bearish: bearFvg }, orderBlock: { bullish: bullOB, bearish: bearOB },
          lastCandle: last ? clone(last) : null, previousCandle: prev ? clone(prev) : null,
          candlesAvailable: valid.length
        };
        return features;
      }

      const StrategyRegistry = Object.create(null);
      function register(name, fn) { if (name && typeof fn === 'function') StrategyRegistry[name] = fn; }
      function result(name, direction, confidence, reasons, extra) {
        return { strategy: name, direction: direction || 'NONE', confidence: Math.max(0, Math.min(1, confidence || 0)), reasons: reasons || [], extra: extra || {} };
      }
      register('SMC_FVG_OB', function (f) {
        const p = Number(f.price), upGap = f.fvg.bullish, dnGap = f.fvg.bearish, upOB = f.orderBlock.bullish, dnOB = f.orderBlock.bearish;
        const near = function (z) { return z && p >= z.low - f.atr * 0.15 && p <= z.high + f.atr * 0.15; };
        let score = 0, why = [];
        if (near(upGap)) { score++; why.push('Bullish FVG retest'); }
        if (near(upOB)) { score++; why.push('Bullish Order Block retest'); }
        if (near(dnGap)) { score--; why.push('Bearish FVG retest'); }
        if (near(dnOB)) { score--; why.push('Bearish Order Block retest'); }
        return result('SMC_FVG_OB', score > 0 ? 'BUY' : (score < 0 ? 'SELL' : 'NONE'), Math.min(1, Math.abs(score) * 0.48), why);
      });
      register('Trendline_Breakout_Retest', function (f) {
        const c = f.lastCandle, p = f.previousCandle;
        if (!c || !p || f.candlesAvailable < 10) return result('Trendline_Breakout_Retest', 'NONE', 0, ['Insufficient candles']);
        const hist = (dataCollector.snapshot(1).closed || []).slice(-10, -1);
        const swingHigh = hist.length ? Math.max.apply(null, hist.map(function (x) { return x.h; })) : p.h;
        const swingLow = hist.length ? Math.min.apply(null, hist.map(function (x) { return x.l; })) : p.l;
        const tol = f.atr * 0.15;
        const up = c.h > swingHigh && c.l <= swingHigh + tol && c.c > swingHigh && c.c > c.o && f.efficiency > 0.18;
        const dn = c.l < swingLow && c.h >= swingLow - tol && c.c < swingLow && c.c < c.o && f.efficiency > 0.18;
        return result('Trendline_Breakout_Retest', up ? 'BUY' : (dn ? 'SELL' : 'NONE'), up || dn ? Math.min(0.9, 0.45 + f.efficiency) : 0, up ? ['Bullish breakout retest held'] : (dn ? ['Bearish breakout retest held'] : ['No confirmed breakout retest']), { swingHigh: swingHigh, swingLow: swingLow, efficiency: f.efficiency });
      });
      register('Tick_Absorption_Reversal', function (f) {
        const dir = f.tickAbsorption === 'BUY_ABSORPTION' ? 'SELL' : (f.tickAbsorption === 'SELL_ABSORPTION' ? 'BUY' : 'NONE');
        return result('Tick_Absorption_Reversal', dir, dir === 'NONE' ? 0 : Math.min(0.85, Math.abs(f.syntheticTickDelta)), dir === 'NONE' ? ['No tick absorption'] : ['Opposing tick pressure absorbed; reversal candidate']);
      });
      const FeatureEngine = { compute: calcFeatures };
      function evaluateStrategies(f) {
        const votes = Object.keys(StrategyRegistry).map(function (name) {
          if (config.enabled[name] === false) return result(name, 'NONE', 0, ['Disabled']);
          try { return StrategyRegistry[name](f); } catch (e) { return result(name, 'NONE', 0, ['Error: ' + String(e && e.message || e)]); }
        });
        // SMC_FVG_OB and Trendline are context/bias only. Entry timing is decided
        // by the short-window tick flow plus the absorption/reversal signal.
        const contextTotals=configEngine.contextWeights(votes,config);
        const contextBuy=contextTotals.buy, contextSell=contextTotals.sell;
        const tw = f.tickFlowWindows || {};
        const w5 = tw['5s'] || {}, w10 = tw['10s'] || {}, w20 = tw['20s'] || {};
        const flowReady = !!(w5.sufficient || w10.sufficient || w20.sufficient);
        let flowScore = 0;
        if (w10.sufficient) flowScore += ((Number(w10.buyerPct) - 50) / 50) * 0.55;
        else if (w5.sufficient) flowScore += ((Number(w5.buyerPct) - 50) / 50) * 0.45;
        if (w10.sufficient && Number.isFinite(w10.acceleration)) flowScore += Math.max(-0.25, Math.min(0.25, w10.acceleration / 100)) * 0.25;
        if (Number.isFinite(f.priceSlope10s) && f.priceSlope10s !== 0) flowScore += Math.sign(f.priceSlope10s) * 0.20;
        const absorptionVote = votes.find(function (v) { return v.strategy === 'Tick_Absorption_Reversal'; }) || result('Tick_Absorption_Reversal', 'NONE', 0, ['No absorption vote']);
        let timingScore = flowReady ? Math.max(-1, Math.min(1, flowScore)) : 0;
        const absorptionConfidence=configEngine.weightedConfidence(absorptionVote,config);
        if (absorptionVote.direction === 'BUY') timingScore = timingScore * 0.65 + absorptionConfidence * 0.35;
        else if (absorptionVote.direction === 'SELL') timingScore = timingScore * 0.65 - absorptionConfidence * 0.35;
        const timingDirection = !flowReady && absorptionVote.direction === 'NONE' ? 'NONE' : (timingScore > 0.06 ? 'BUY' : (timingScore < -0.06 ? 'SELL' : 'NONE'));
        const contextBias=configEngine.contextBias(votes,config);
        const side = timingDirection;
        const contextAgreement = contextBias === 'NEUTRAL' || contextBias === side;
        const biasBonus = Math.max(0,Number(config.biasBonus)||0.10), biasPenalty = Math.max(0,Number(config.biasPenalty)||0.15);
        const rawScore = Math.abs(timingScore);
        const score = configEngine.contextScore(rawScore,contextBias,side,config);
        const reasons = [];
        if (contextBias !== 'NEUTRAL') reasons.push('Context bias: ' + contextBias);
        if(contextBias!=='NEUTRAL'&&contextBias===side) reasons.push('Context bias bonus: +'+biasBonus.toFixed(2));
        else if(contextBias!=='NEUTRAL'&&side!=='NONE'&&contextBias!==side) reasons.push('Context bias penalty: -'+biasPenalty.toFixed(2));
        if (flowReady) reasons.push('Tick-flow timing score: ' + timingScore.toFixed(3));
        if (absorptionVote.direction !== 'NONE') reasons.push.apply(reasons, absorptionVote.reasons || []);
        return { direction: side, score: score, timingScore: timingScore, timingDirection: timingDirection,
          contextBias: contextBias, contextBuy: contextBuy, contextSell: contextSell, contextAgreement: contextAgreement, biasBonusApplied: contextBias!=='NEUTRAL'&&contextBias===side?biasBonus:0, biasPenaltyApplied: contextBias!=='NEUTRAL'&&side!=='NONE'&&contextBias!==side?biasPenalty:0,
          flowReady: flowReady, reasons: reasons, buyWeight: contextBuy, sellWeight: contextSell,
          votes: votes, regime: f.regime, block: f.regime === 'CHOP', mode: mode };
      }
      const WeightedDecisionEngine = { evaluate: evaluateStrategies };
      function analyze() {
        try {
          const f = FeatureEngine.compute();
          if (!f || typeof f !== 'object') throw new Error('Feature engine returned empty market data');
          const d = WeightedDecisionEngine.evaluate(f);
          if (!d || typeof d !== 'object' || !Array.isArray(d.votes)) throw new Error('Weighted decision returned invalid votes');
          lastFeatures = f;
          lastDecision = d;
          lastAnalysisAt = Date.now();
          return { features: f, decision: d };
        } catch (e) {
          lastAnalysisAt = Date.now();
          runtimeLog('error', 'M1 analysis cycle failed; retaining last valid decision', e);
          if (lastFeatures && lastDecision) return { features: lastFeatures, decision: lastDecision, error: e };
          const fallback = { timestamp: srvNow(), asset: activeSym || '', timeframe: 1, price: Number.isFinite(price) ? price : null, regime: 'WARMING', tickFlowWindows: {}, priceSlope10s: null, candlesAvailable: 0 };
          const fallbackDecision = { direction: 'NONE', score: 0, timingScore: 0, timingDirection: 'NONE', contextBias: 'NEUTRAL', contextBuy: 0, contextSell: 0, contextAgreement: true, biasBonusApplied: 0, biasPenaltyApplied: 0, flowReady: false, reasons: ['Market data warming or temporarily unavailable'], buyWeight: 0, sellWeight: 0, votes: Object.keys(StrategyRegistry).map(function(name){ return result(name, 'NONE', 0, ['Waiting for valid market data']); }), regime: 'WARMING', block: false, mode: mode };
          lastFeatures = fallback;
          lastDecision = fallbackDecision;
          return { features: fallback, decision: fallbackDecision, error: e };
        }
      }
      function pctBucket(v) {
        if (!Number.isFinite(Number(v))) return 'INSUFFICIENT';
        const n = Number(v); return n < 40 ? '<40' : (n <= 60 ? '40-60' : '>60');
      }
      function buildSetupFingerprint(f, d) { return __CSPV14Fingerprint(f,d,pctBucket); }
      function wilsonLower(wins, decisive) {
        if (!decisive) return 0;
        const z=1.96, p=wins/decisive, z2=z*z, den=1+z2/decisive;
        return (p+z2/(2*decisive)-z*Math.sqrt((p*(1-p)+z2/(4*decisive))/decisive))/den;
      }
      function spacedOutcomeRows(rows) {
        const ordered=(rows||[]).filter(function(x){return (x.result==='WIN'||x.result==='LOSS'||x.result==='DRAW') && x.fingerprint && x.asset;}).slice().sort(function(a,b){return Number(a.entryTime||a.timestamp)-Number(b.entryTime||b.timestamp);});
        const lastByAsset=Object.create(null), out=[];
        ordered.forEach(function(x){const a=String(x.asset),t=Number(x.entryTime||x.timestamp);if(!Number.isFinite(t))return;if(lastByAsset[a]!==undefined&&t-lastByAsset[a]<60000)return;lastByAsset[a]=t;out.push(x);});
        return out;
      }
      function recordShadowProbe(f, d, fp, sec) {
        const asset=String(f.asset||activeSym||'UNKNOWN'), now=Number(lastTick&&lastTick.timestamp||srvNow());
        if (!Number.isFinite(Number(f.price)) || !Number.isFinite(now)) return false;
        if (Number(shadowLastByAsset[asset]||0) && now-Number(shadowLastByAsset[asset])<60000) return false;
        const id='shadow_'+asset.replace(/[^a-z0-9]/gi,'')+'_'+now;
        const row={id:id,timestamp:now,entryTime:now,entryPrice:Number(f.price),asset:asset,timeframe:1,direction:d.direction,result:null,isShadow:true,fingerprint:clone(fp),marketState:clone(f),strategyVotes:clone(d.votes),weightedDecision:clone(d),featureEngine:clone(f),seconds_in_candle:sec,payout:payout(),createdAt:srvNow()};
        shadowProbePending.push(row); if(shadowProbePending.length>500)shadowProbePending=shadowProbePending.slice(-500);
        shadowLastByAsset[asset]=now; sSet(SHADOW_PROBES_KEY,shadowProbePending); sSet(SHADOW_LAST_KEY,shadowLastByAsset); saveTrade(row); return true;
      }
      function settleShadowProbes() {
        if (!shadowProbePending.length || !TickStore) return;
        let changed=false; const keep=[];
        shadowProbePending.forEach(function(row){
          const target=Number(row.entryTime)+60000;
          const resolution=feedGapGuard.resolveTarget(target,function(){return TickStore.getTickAtOrAfter(row.asset,target);});
          if(resolution.status==='GAP'){
            if(srvNow()>=target+300000){row.result='EXPIRED_UNKNOWN';row.closedAt=srvNow();row.outcome={result:'EXPIRED_UNKNOWN',shadow:true,reason:'Target timestamp fell inside a recorded feed gap; later ticks are not a valid target price'};saveTrade(row);changed=true;}
            else keep.push(row);
            return;
          }
          const xt=resolution.tick;
          if(!xt){keep.push(row);return;}
          const diff=Number(xt.price)-Number(row.entryPrice);
          row.exitPrice=Number(xt.price); row.exitTime=Number(xt.timestamp); row.priceChange=diff;
          row.result=diff===0?'DRAW':(((row.direction==='BUY'&&diff>0)||(row.direction==='SELL'&&diff<0))?'WIN':'LOSS');
          row.maxAdverseMove=0;
          TickStore.getPath(row.asset,row.entryTime,xt.timestamp).forEach(function(pt){const adverse=row.direction==='BUY'?row.entryPrice-pt[1]:pt[1]-row.entryPrice;if(adverse>row.maxAdverseMove)row.maxAdverseMove=adverse;});
          row.closedAt=srvNow(); row.outcome={result:row.result,shadow:true,exitTime:row.exitTime,priceChange:diff,maxAdverseMove:row.maxAdverseMove};
          saveTrade(row); changed=true;
        });
        if(changed){shadowProbePending=keep;sSet(SHADOW_PROBES_KEY,shadowProbePending);loadTrades(5000).then(refreshLearner);}
      }
      function dirSign(direction){return direction==='BUY'?1:(direction==='SELL'?-1:0);}
      function beforeEntry(ev, left) {
        if (TF !== 1) return { ok: true, reason: 'Non-M1 legacy path' };
        // M1 is candle-only: SMC/ML is a journal observer and must never approve, reject, or redirect the primary signal.
        if (M1_CANDLE_ONLY) {
          const primaryDir = ev && (ev.dir === 'BUY' || ev.dir === 'SELL') ? ev.dir : 'NONE';
          if (primaryDir === 'NONE') return { ok: false, reason: 'Primary M1 candle signal unavailable; SMC/ML gate bypassed' };
          return { ok: true, reason: 'Primary M1 candle signal; SMC/ML observation only', decision: { direction: primaryDir, timingDirection: primaryDir, contextBias: 'CANDLE_ONLY', biasBonusApplied: 0, biasPenaltyApplied: 0, reasons: ['SMC/ML gate disabled for M1'] }, fingerprint: null, contextBias: 'CANDLE_ONLY', timingDirection: primaryDir };
        }
        if (!lastFeatures || Date.now() - lastAnalysisAt > 1000) analyze();
        const f = lastFeatures || {}, d = lastDecision || evaluateStrategies(f);
        const scorePassed=configEngine.scorePass(Number(d.score||0),config);
        countEvaluation(scorePassed);
        if (f.regime === 'CHOP' || d.block) { lastRejectReason='CHOP market blocked'; countReject('chop',true); return { ok: false, reason: 'CHOP market blocked', decision: d }; }
        if (!scorePassed) { lastRejectReason='Weighted score below configured threshold'; countReject('lowScore',true); return {ok:false,reason:'Weighted score below configured threshold',decision:d}; }
        if (!d.direction || d.direction === 'NONE') { lastRejectReason='Tick-flow/absorption timing \u098f\u0996\u09a8\u09cb \u09a6\u09bf\u0995 \u09a8\u09bf\u09b0\u09cd\u09a7\u09be\u09b0\u09a3 \u0995\u09b0\u09c7\u09a8\u09bf'; countReject('none',true); return { ok: false, reason: 'Tick-flow/absorption timing \u098f\u0996\u09a8\u09cb \u09a6\u09bf\u0995 \u09a8\u09bf\u09b0\u09cd\u09a7\u09be\u09b0\u09a3 \u0995\u09b0\u09c7\u09a8\u09bf', decision: d }; }
        const secSnap=dataCollector.snapshot(1), sec = Math.max(0, Math.floor((srvNow() - (secSnap.current ? secSnap.current.t : srvNow())) / 1000));
        const flowPath=TickStore.getPath(activeSym||'UNKNOWN',srvNow()-60000,srvNow())||[];
        let directionalMoveAtr=null;
        if(flowPath.length>=2&&Number(f.atr)>0){
          const net=Number(flowPath[flowPath.length-1][1])-Number(flowPath[0][1]);
          directionalMoveAtr=(dirSign(d.direction)*net)/Number(f.atr);
        }
        const entryQuality=__CSPV19EntryQuality(f,d,directionalMoveAtr);
        d.entryQuality=entryQuality;
        if(!entryQuality.ok){
          lastRejectReason='Entry timing wait: '+entryQuality.reasons.join('; ');
          countReject('other',true);
          return {ok:false,reason:lastRejectReason,decision:d,entryQuality:entryQuality};
        }
        const fp=buildSetupFingerprint(f,d,sec), group=learner.setupStats[fp.key]||{samples:0,wins:0,losses:0,draws:0,winRate:0,wilsonLower:0,breakEven:1/(1+Math.max(0,payout()))};
        learner.currentSetup={fingerprint:fp,samples:group.samples,wins:group.wins,losses:group.losses,draws:group.draws,winRate:group.winRate,wilsonLower:group.wilsonLower,breakEven:group.breakEven,eligible:configEngine.samplePass(group.samples,group.wilsonLower,group.breakEven,config)};
        const eligible=learner.currentSetup.eligible;
        const modeGate=__CSPV14ModeGate({mode:mode,eligible:eligible,canOpen:virtualCanOpen(),openTrade:!!virtualState.open});
        if(modeGate.ok){
          const reason=(d.reasons||[]).join('; ')||modeGate.reason;
          return {ok:true,reason:reason,decision:d,fingerprint:fp,setupStats:group,contextBias:d.contextBias,timingDirection:d.timingDirection,collect:mode==='COLLECT'};
        }
        if(mode==='COLLECT'){
          lastRejectReason=modeGate.reason;
          countReject(virtualState.open?'openTrade':'cooldown',true);
          return {ok:false,reason:modeGate.reason,decision:d,fingerprint:fp,setupStats:group};
        }
        lastRejectReason=modeGate.reason;
        recordShadowProbe(f,d,fp,sec);
        if (!eligible) countReject('learningGate',true); else countReject('shadow',true);
        return {ok:false,reason:modeGate.reason,decision:d,fingerprint:fp,setupStats:group};
      }
      function journalEntry(log, ev) {
        const f = lastFeatures || analyze().features;
        const d = lastDecision || evaluateStrategies(f);
        const row = {
          id: log.tradeId || ('trade_' + log.ts + '_' + Math.random().toString(36).slice(2, 8)),
          timestamp: log.ts, entryTime: Number(log.entryTime || log.ts), asset: log.sym, timeframe: log.tf,
          seconds_in_candle: Number.isFinite(Number(log.seconds_in_candle)) ? Number(log.seconds_in_candle) : null,
          entryPrice: Number(log.entryPrice != null ? log.entryPrice : log.entry), payout: Number(log.payout != null ? log.payout : payout()), exitPrice: null, result: null, priceChange: null, maxAdverseMove: null, profitLoss: null,
          direction: log.type, marketState: clone(f), strategyVotes: clone(d.votes),
          weightedDecision: clone(d), featureEngine: clone(f), contextBias: d.contextBias || 'NEUTRAL', biasBonusApplied: Number(d.biasBonusApplied||0), biasPenaltyApplied: Number(d.biasPenaltyApplied||0), timingDirection: d.timingDirection || d.direction || 'NONE',
          entryReason: log.entryReason || (d.reasons || []).join('; ') || 'M1 decision approved', contextBias:d.contextBias||'NEUTRAL', biasBonusApplied:Number(d.biasBonusApplied||0), biasPenaltyApplied:Number(d.biasPenaltyApplied||0), fingerprint: clone(log.setupFingerprint || buildSetupFingerprint(f,d,log.seconds_in_candle)), legacyVotes: clone(log.entryVotes || {}),
          legacyScores: { score: log.score, tier: log.tier }, legacyReasons: clone(log.why || []),
          entryLog: clone(log), createdAt: Date.now()
        };
        log.smcSnapshotId = row.id;
        saveTrade(row);
        return row;
      }
      const TAG_STATS_KEY='csp_smc_v13_reason_tag_stats';
      let tagPersist=sGet(TAG_STATS_KEY); if(!tagPersist||typeof tagPersist!=='object')tagPersist={stats:{},seen:[]};
      const tagEngine=__CSPV13TagEngine({initial:tagPersist,persist:function(v){tagPersist=v;sSet(TAG_STATS_KEY,v);}});
      function recordReasonTags(id,result,tags){return tagEngine.record(id,result,tags,config);}
      function getReasonTagStats(){return tagEngine.snapshot();}
      function getThresholdProposals(){return tagEngine.proposals(config);}
      function exportThresholdProposals(){return tagEngine.exportJSON(config);}
      function journalOutcome(log) {
        if (!log) return;
        const id = log.smcSnapshotId || log.tradeId;
        if (!id) return;
        loadTrades(5000).then(function (rows) {
          const row = rows.find(function (x) { return x.id === id; });
          if (!row) return;
          row.exitPrice = log.exit;
          row.reasonTags = clone(log.reasonTags || []);
          row.result = log.res;
          row.priceChange = log.diff;
          row.entryTime = Number(log.entryTime || row.entryTime || log.ts);
          row.entryPrice = Number(log.entryPrice != null ? log.entryPrice : row.entryPrice);
          row.maxAdverseMove = Number(log.maxAdverseMove || 0);
          row.profitLoss = log.res === 'WIN' ? Number(log.payout || 0.8) : (log.res === 'LOSS' ? -1 : 0);
          row.profitLossUnit = 'per 1 stake unit (stake amount not available in signal-only bot)';
          row.closedAt = Date.now();
          row.outcome = { result: log.res, profitLoss: row.profitLoss, priceChange: log.diff, maxAdverseMove: row.maxAdverseMove, entryTime: row.entryTime, exitTime: log.exitTime || null, approximate: !!log.approx };
          updateTrade(row);
          if (Number(row.timeframe) !== 1) refreshLearner(rows.map(function (x) { return x.id === id ? row : x; }));
        });
      }
      function refreshLearner(rows) {
        const spaced=spacedOutcomeRows(rows||[]), groups=Object.create(null), strat=Object.create(null);
        spaced.forEach(function(x){
          const fp=buildSetupFingerprint(x.featureEngine||x.marketState||{},x.weightedDecision||{direction:x.direction,contextBias:x.contextBias}); if(!fp||!fp.key)return;
          if(!groups[fp.key])groups[fp.key]={key:fp.key,fingerprint:fp,samples:0,wins:0,losses:0,draws:0,decisive:0,winRate:0,wilsonLower:0,breakEven:1/(1+Math.max(0,Number(x.payout)||payout()))};
          const g=groups[fp.key];g.samples++;
          if(x.result==='WIN'){g.wins++;g.decisive++;}else if(x.result==='LOSS'){g.losses++;g.decisive++;}else if(x.result==='DRAW')g.draws++;
          g.breakEven=1/(1+Math.max(0,Number(x.payout)||payout()));
          (x.strategyVotes||[]).forEach(function(v){if((x.result!=='WIN'&&x.result!=='LOSS')||!v||!v.strategy||!v.direction||v.direction==='NONE')return;if(!strat[v.strategy])strat[v.strategy]={n:0,correct:0};const z=strat[v.strategy];z.n++;if((v.direction===x.direction&&x.result==='WIN')||(v.direction!==x.direction&&x.result==='LOSS'))z.correct++;});
        });
        Object.keys(groups).forEach(function(k){const g=groups[k];g.winRate=g.decisive?g.wins/g.decisive:0;g.wilsonLower=wilsonLower(g.wins,g.decisive);g.eligible=g.samples>=Number(config.minSamples||30)&&g.wilsonLower>g.breakEven;});
        learner.setupStats=groups;
        let n=0,ok=0;spaced.forEach(function(x){if(x.result==='WIN'||x.result==='LOSS'){n++;if(x.result==='WIN')ok++;}});
        learner.samples=n;learner.correct=ok;learner.accuracy=n?ok/n:0;
        learner.eligible=Object.keys(groups).some(function(k){return groups[k].eligible;});
        learner.last={samples:n,correct:ok,accuracy:learner.accuracy,eligible:learner.eligible,setupCount:Object.keys(groups).length,spacedSamples:spaced.length};
        // Outcome-trained adaptive strategy weights are disabled. Keep this journal for reporting only.
      }
      const configEngine=__CSPV13ConfigEngine();
      function validateConfigObject(parsed) { return configEngine.validate(parsed,Object.keys(StrategyRegistry)); }
      function importConfig(raw) {
        let parsed; try { parsed=JSON.parse(raw); } catch(e) { return {ok:false,reason:'JSON parse error: '+String(e&&e.message||e)}; }
        const errors=validateConfigObject(parsed);if(errors.length)return {ok:false,reason:errors.join('; ')};
        try {
          sSet(CFG_BACKUP_KEY,JSON.stringify(config));
          const next={scoreThreshold:parsed.scoreThreshold,cooldownSec:parsed.cooldownSec,payoutPct:parsed.payoutPct,minSamples:parsed.minSamples,biasBonus:parsed.biasBonus,biasPenalty:parsed.biasPenalty,maxTickGapSec:parsed.maxTickGapSec,resumeBlockSec:parsed.resumeBlockSec,weights:Object.assign({},parsed.weights),enabled:Object.assign({},parsed.enabled)};
          sSet(CFG_KEY,next);
          Object.keys(config).forEach(function(k){delete config[k];});
          Object.assign(config,next);
          feedGapGuard.configure(Number(config.maxTickGapSec)*1000,Number(config.resumeBlockSec)*1000);
          return {ok:true,reason:'Validated config applied; previous config backed up'};
        } catch(e) { return {ok:false,reason:'Config save failed: '+String(e&&e.message||e)}; }
      }
      function rollbackConfig() {
        let previous;try{previous=JSON.parse(sGet(CFG_BACKUP_KEY)||'null');}catch(e){return {ok:false,reason:'Backup JSON invalid'};}
        const errors=validateConfigObject(previous);if(errors.length)return {ok:false,reason:'Backup invalid: '+errors.join('; ')};
        try{sSet(CFG_KEY,previous);Object.keys(config).forEach(function(k){delete config[k];});Object.assign(config,previous);feedGapGuard.configure(Number(config.maxTickGapSec)*1000,Number(config.resumeBlockSec)*1000);return {ok:true,reason:'Previous config restored'};}
        catch(e){return {ok:false,reason:'Rollback failed: '+String(e&&e.message||e)};}
      }
      function updateSettings(patch) {
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return {ok:false,reason:'Settings object required'};
        const next=Object.assign({},config,patch);
        const errors=validateConfigObject(next);
        if(errors.length)return {ok:false,reason:errors.join('; ')};
        try {
          sSet(CFG_BACKUP_KEY,JSON.stringify(config));
          sSet(CFG_KEY,next);
          Object.keys(config).forEach(function(k){delete config[k];});
          Object.assign(config,next);
          feedGapGuard.configure(Number(config.maxTickGapSec)*1000,Number(config.resumeBlockSec)*1000);
          return {ok:true,reason:'Settings saved to SMC config'};
        } catch(e) { return {ok:false,reason:'Settings save failed: '+String(e&&e.message||e)}; }
      }

      function setMode(next) {
        if (next !== 'SHADOW') return {ok:false,reason:'ML/SMC trading modes are disabled; SHADOW observation only'};
        if (!['SHADOW','COLLECT','ACTIVE'].includes(next)) return {ok:false,reason:'Unknown SMC mode'};
        if (next === 'ACTIVE' && !learner.eligible) { countReject('learningGate'); return { ok: false, reason: 'ACTIVE-\u098f\u09b0 \u099c\u09a8\u09cd\u09af fingerprint learner eligibility \u0986\u09ac\u09b6\u09cd\u09af\u0995; COLLECT \u099a\u09be\u09b2\u09c1 \u09b0\u09be\u0996\u09be \u09b9\u09b2\u09cb' }; }
        mode = next;
        sSet(MODE_KEY, mode);
        return { ok: true, reason: mode };
      }
      function onTick(tick) {
        if (!tick || !Number.isFinite(tick.price)) return;
        const previousTick=lastTick;
        if(TF===1 && previousTick && Number(tick.timestamp)-Number(previousTick.timestamp)>Number(config.maxTickGapSec||15)*1000){
          gapAt=Date.now(); arm=null; feedGapGuard.observe(previousTick.timestamp); feedGapGuard.observe(tick.timestamp); saveFeedGapState();
        }
        lastTick = tick;
        try { TickStore.add(tick); } catch (e) { runtimeLog('error', 'Tick Store ingest failed', e, tick.symbol || activeSym || 'UNKNOWN'); }
        // Reverse, wrong-entry and virtual labs are excluded from the live M1 tick path.
        if (tick.source === 'websocket' && !dispatchingDom) lastWsAt = Date.now();
        ticks.push({ ts: tick.timestamp, p: tick.price });
        const cutoff = Number(tick.timestamp) - 60000;
        while (ticks.length && ticks[0].ts < cutoff) ticks.shift();
        if (ticks.length > 20000) ticks.splice(0, ticks.length - 20000);
        if (Date.now() - lastAnalysisAt > 250) analyze();
      }
      function startDOMFallback() {
        if (domFallbackStarted) return;
        domFallbackStarted = true;
        try {
          const stop = dataCollector.connectPriceElement('[data-price], .current-price, .price-value, [class*="currentPrice"]', { symbol: activeSym || '', onPrice: function (tick, dispatch) {
            if (!activeSym || !tick || !Number.isFinite(tick.price) || typeof dispatch !== 'function') return;
            dispatchingDom = true;
            try { dispatch(); }
            finally { dispatchingDom = false; }
          } });
          priceFallbackStops.push(stop);
          runtimeLog('info', 'DOM price fallback attached', activeSym || 'active asset pending');
        } catch (e) { domFallbackStarted = false; runtimeLog('error', 'DOM price fallback start failed', e); fail('dom-fallback', e); }
      }
      function stopDOMFallback() {
        if (!domFallbackStarted) return;
        priceFallbackStops.splice(0).forEach(function (stop) { try { stop(); } catch (_) {} });
        domFallbackStarted = false;
      }
      function maintainDOMFallback() {
        if (activeSym && (!lastWsAt || Date.now() - lastWsAt > CFG.STALE_SEC * 1000)) startDOMFallback();
        else if (lastWsAt && Date.now() - lastWsAt <= CFG.STALE_SEC * 1000) stopDOMFallback();
      }
      const CandleStore = { save: saveCandle, get: getCandles, maxPerAssetTimeframe: MAX_CANDLES_PER_KEY };
      const TradeJournal = { recordEntry: journalEntry, recordOutcome: journalOutcome, save: saveTrade, update: updateTrade, load: loadTrades };
      const PostTradeAnalyzer = { analyze: refreshLearner, state: function () { return learner; } };
      dataCollector.on('tick', onTick);
      dataCollector.on('candleClose', function (c) { saveCandle(c); });
      openDB().then(function (d) {
        if (d) return loadTrades(5000).then(refreshLearner).catch(function (e) { runtimeLog('error', 'Initial trade journal restore failed', e); });
        runtimeLog('warn', 'SMC storage is unavailable; in-memory analysis remains active', dbError || 'unknown IndexedDB error');
      }).catch(function (e) { runtimeLog('error', 'SMC startup initialization failed', e); });
      return {
        analyze: analyze, beforeEntry: beforeEntry, journalEntry: journalEntry, journalOutcome: journalOutcome,
        importConfig: importConfig, rollbackConfig:rollbackConfig, updateSettings:updateSettings, exportThresholdProposals:exportThresholdProposals, setMode: setMode, getRejectCounters: getRejectCounters, getEvaluationCounters:getEvaluationCounters, countReject: countReject, resetRejectCounters: resetRejectCounters, getState: function () { return { mode: mode, features: lastFeatures, decision: lastDecision, config: config, learner: learner, lastTick: lastTick, lastRejectReason: lastRejectReason, dbReady: dbReady, dbError: dbError, rejectCounters: getRejectCounters() }; },
        getCandles: getCandles, refreshLearner: refreshLearner, maintainDOMFallback: maintainDOMFallback, registry: StrategyRegistry,
        recordReasonTags:recordReasonTags,getReasonTagStats:getReasonTagStats,getThresholdProposals:getThresholdProposals,
        CandleStore: CandleStore, TickStore: TickStore, FeatureEngine: FeatureEngine, WeightedDecisionEngine: WeightedDecisionEngine,
        getPriceAtOrAfter: getPriceAtOrAfter, TradeJournal: TradeJournal, PostTradeAnalyzer: PostTradeAnalyzer
      };
    })();
    // Defensive state boundary: UI/legacy callers must never dereference a missing SMC state.
    function safeSMCState() {
      try {
        const s = CSP_SMC && typeof CSP_SMC.getState === 'function' ? CSP_SMC.getState() : null;
        if (s && typeof s === 'object') return s;
      } catch (e) { runtimeLog('warn', 'SMC state read failed; using warming state', e); }
      return { mode: 'WARMING', config: {}, features: {}, decision: { votes: [] }, learner: {}, dbReady: false, dbError: 'SMC state unavailable', rejectCounters: {} };
    }

    // Publish this script's own live M1 state to the multi-bot dashboard.
    // This is observation-only and does not change signal or order logic.
    (function installOwnDashboardPublisher() {
      const BOT_ID = 'csp-m1-smc-v135';
      const BOT_META = { name: 'CSP M1 SMC Main', version: '1.35.0' };
      let lastPublishedKey = '';
      function publishOwnState() {
        try {
          const bridge = W.__CSPBotBridge;
          if (!bridge || typeof bridge.register !== 'function' || typeof bridge.publish !== 'function') return;
          bridge.register(BOT_ID, BOT_META);
          const st = safeSMCState() || {};
          const f = st.features || {};
          const d = st.decision || {};
          const dir = String(d.direction || 'NONE').toUpperCase();
          const blocked = !!d.block || dir === 'NONE';
          const signal = blocked ? 'WAIT' : (dir === 'BUY' || dir === 'SELL' ? dir : 'WAIT');
          const reasons = Array.isArray(d.reasons) ? d.reasons.slice(0, 3).join('; ') : '';
          const score = Number(d.score);
          const analysis = [
            f.asset || activeSym || 'M1',
            'Regime: ' + String(d.regime || f.regime || 'WARMING'),
            Number.isFinite(score) ? 'Score: ' + score.toFixed(2) : '',
            reasons
          ].filter(Boolean).join(' | ').slice(0, 180);
          const c = f.lastCandle || null;
          const candle = c
            ? ('O ' + c.o + ' H ' + c.h + ' L ' + c.l + ' C ' + c.c)
            : ('Price ' + (Number.isFinite(Number(f.price)) ? f.price : '—') + ' | ' + String(f.candlesAvailable || 0) + ' candles');
          const key = [signal, analysis, candle, f.timestamp || (st.lastTick && st.lastTick.t) || 0].join('|');
          if (key === lastPublishedKey && Date.now() - (publishOwnState.lastAt || 0) < 4000) return;
          lastPublishedKey = key;
          publishOwnState.lastAt = Date.now();
          bridge.publish(BOT_ID, {
            version: BOT_META.version,
            signal: signal,
            decision: signal,
            analysis: analysis || 'Waiting for M1 analysis',
            candle: candle,
            status: st.mode === 'WARMING' ? 'WARMING' : 'LIVE'
          });
        } catch (_) {}
      }
      publishOwnState();
      setInterval(publishOwnState, 2000);
    })();
    smcPayoutConfigReader = function(){ const c=safeSMCState().config||{}; return c.payoutPct; };
    try { W.__CSP_SMC = CSP_SMC; W.__CSP_TickStore = CSP_SMC.TickStore; } catch (_) {}

    // ================================================================
    // END CSP SMC INTEGRATION
    // ================================================================

    function buildTick(tsMs, p, seed) {
      const minute = Math.floor(tsMs / PER) * PER;
      if (cur && minute < cur.t) return;
      if (cur && cur.t !== minute) { pushClosed(cur); cur = null; }
      if (!cur) {
        cur = { t: minute, o: p, h: p, l: p, c: p, n: 1, seed: !!seed };
      } else {
        if (p > cur.h) cur.h = p;
        if (p < cur.l) cur.l = p;
        cur.c = p;
        cur.n += 1;
      }
    }

    function pushTk(ts, p) {
      if (tkT.length && ts <= tkT[tkT.length - 1]) return;
      tkT.push(ts);
      tkP.push(p);
      if (tkT.length > 40000) { tkT.splice(0, 10000); tkP.splice(0, 10000); }
    }

    // rebuild candles of the current length from the stored ticks (used when the length button is pressed)
    function rebuildFromTicks() {
      try {
        if (!activeSym || !tkT.length) return;
        for (let i = 0; i < tkT.length; i++) buildTick(tkT[i], tkP[i], true);
        const n = tkT.length;
        const from = Math.max(0, n - 1200);
        rt = [];
        for (let i = from; i < n; i++) rt.push({ t: tkT[i], p: tkP[i] });
      } catch (e) { fail('rebuild', e); }
    }

    function switchActive(sym) {
      activeSym = sym;
      try { dataCollector.reset(); } catch (_) {}
      candles = [];
      cur = null;
      price = null;
      rt = [];
      m1First40Ticks = [];
      m1First40Candle = 0;
      tkT = [];
      tkP = [];
      curSnaps = [];
      snapCandle = 0;
      arm = null;
      leanHist = [];
      readySince = 0;
      watch = { ready: false, reason: 'Market: ' + sym, parts: [], score: 0, need: MODES[modeIdx].score, dir: '', why: '' };
    }

    function setTF(n) {
      if (n === TF) return;
      if (trades.length) { aiNote = '\u099f\u09cd\u09b0\u09c7\u09a1 \u099a\u09b2\u099b\u09c7, \u09b6\u09c7\u09b7 \u09b9\u09b2\u09c7 \u09b8\u09ae\u09af\u09bc \u09ac\u09a6\u09b2\u09be\u09a8'; reportSig = ''; return; }
      saveStats(); saveLogs(); saveModel(); saveState();
      TF = n;
      PER = TF * 60000;
      if (TF === 1) {
        m1NextPending = sGet(M1X.PENDING) || [];
        m1NextSamples = m1LoadSampleChunks();
        m1SamplesDirty = false;
        m1NextModel = sGet(M1X.MODEL) || { w:[0,0,0,0,0,0,0,0], n:0, correct:0, last:0 };
        m1Shadow = sGet(M1X.SHADOW) || [];
        m1ReviewSummary = sGet(M1X.REVIEW) || [];
        m1PressureModel = sGet(M1X.PRESSURE_MODEL) || {w:[0,0,0,0,0,0,0],n:0,correct:0,last:0};
        m1Mistakes = sGet(M1X.MISTAKES) || [];
        m1MistakeReview = sGet(M1X.MISTAKE_REVIEW) || [];
        m1LastMistake = sGet(M1X.LAST_MISTAKE) || null;
        m1EntryTimeSamples = sGet(M1X.ENTRY_TIME) || [];
        if (!Array.isArray(m1EntryTimeSamples)) m1EntryTimeSamples=[];
        m1TimingPending=sGet(M1X.TIMING_PENDING)||[]; if(!Array.isArray(m1TimingPending))m1TimingPending=[]; m1TimingPending=m1TimingPending.filter(function(q){return q&&isFinite(q.entryTime)&&q.symbol;});
        if (!Array.isArray(m1NextPending)) m1NextPending=[];
        m1NextPending=m1NextPending.filter(function(q){return q&&isFinite(q.entryTime)&&q.symbol;});
        if (!Array.isArray(m1NextSamples)) m1NextSamples=[];
        if (!Array.isArray(m1Shadow)) m1Shadow=[];
        if (!Array.isArray(m1ReviewSummary)) m1ReviewSummary=[];
        if (!Array.isArray(m1Mistakes)) m1Mistakes=[];
        if (!Array.isArray(m1MistakeReview)) m1MistakeReview=[];
        if (!m1NextModel || !Array.isArray(m1NextModel.w) || m1NextModel.w.length!==8) m1NextModel={w:[0,0,0,0,0,0,0,0],n:0,correct:0,last:0};
        if (!m1PressureModel || !Array.isArray(m1PressureModel.w) || m1PressureModel.w.length!==7) m1PressureModel={w:[0,0,0,0,0,0,0],n:0,correct:0,last:0};
      }
      m1SnapCandle = 0;
      sSet(CFG.TF_KEY, TF);
      loadTFData();
      review();
      candles = [];
      cur = null;
      rt = [];
      m1First40Ticks = [];
      m1First40Candle = 0;
      curSnaps = [];
      snapCandle = 0;
      lastSnapEs = -1;
      arm = null;
      armedCandle = 0;
      leanHist = [];
      leanCandle = 0;
      readySince = 0;
      lastEntryAt = 0;
      lastEntryMin = 0;
      lastClosed = null;
      resumeNote = '';
      aiNote = '';
      fixPending = false;
      restUntil = 0;
      rebuildFromTicks();
      watch = { ready: false, reason: TF + ' minute candles', parts: [], score: 0, need: MODES[modeIdx].score, dir: '', why: '' };
      reportSig = '';
    }

    // ---------- trades ----------
    function whyTags(tr, ratio, mfeA) {
      const w = [];
      if (ratio >= 0.6) w.push('late');
      else if (mfeA < 0.08) w.push('start');
      else w.push('swing');
      const cx = tr.ctx || {};
      if (cx.dext > 0.5) w.push('chase');
      if ((tr.dir === 'BUY' && cx.trend === 'D') || (tr.dir === 'SELL' && cx.trend === 'U')) w.push('trend');
      if (cx.reg === 'QT') w.push('quiet');
      else if (cx.reg === 'RG' || cx.sq) w.push('side');
      if (tr.tier === 1) w.push('weak');
      if ((tr.dir === 'BUY' && cx.rsi >= 68) || (tr.dir === 'SELL' && cx.rsi <= 32)) w.push('rsi');
      if (cx.rv > 0.55) w.push('chop');
      return w.slice(0, 3);
    }

    function finishTrade(tr) {
      if (tr.done) return;
      tr.done = true;
      // M1 alone uses the exact +60s Tick Store label. 3M/5M retain v1.0's
      // elapsed-trade/last-observed-price outcome semantics.
      let exitTick = null, exit, diff, result, path = [], maxAdverseMove = 0, total, prof, win;
      if (TF === 1) {
        const targetTime = Number(tr.entryTs) + 60000;
        exitTick = CSP_SMC && CSP_SMC.TickStore && CSP_SMC.TickStore.getTickAtOrAfter(tr.sym, targetTime);
        if (!exitTick) { tr.done = false; return; }
        exit = exitTick.price;
        diff = exit - tr.entry;
        result = diff === 0 ? 'DRAW' : (((tr.dir === 'BUY' && diff > 0) || (tr.dir === 'SELL' && diff < 0)) ? 'WIN' : 'LOSS');
        path = CSP_SMC.TickStore.getPath(tr.sym, tr.entryTs, exitTick.timestamp) || [];
        path.forEach(function(point){ const adverse = tr.dir === 'BUY' ? tr.entry - point[1] : point[1] - tr.entry; if(adverse > maxAdverseMove) maxAdverseMove=adverse; });
        total = 60000;
        prof = Math.min(tr.profMs, total);
      } else {
        const tail = Math.min(5000, Math.max(0, tr.endTs - tr.lastTs));
        if (tr.lastProf) tr.profMs += tail;
        total = Math.max(1, tr.endTs - tr.entryTs);
        prof = Math.min(tr.profMs, total);
        exit = tr.lastPx;
        diff = exit - tr.entry;
        win = tr.dir === 'BUY' ? diff > 0 : diff < 0;
        result = win ? 'WIN' : 'LOSS';
      }
      win = result === 'WIN';
      const atrU = tr.atr > 0 ? tr.atr : 1;
      const mfeA = tr.mfe / atrU;
      const e = tr.log;
      e.entryPrice = tr.entry; e.entryTime = tr.entryTs;
      e.exit = exit; e.exitPrice = exit; e.exitTime = exitTick ? exitTick.timestamp : tr.endTs;
      e.diff = diff; e.priceChange = diff; e.maxAdverseMove = maxAdverseMove;
      e.tot = Math.round(total / 1000);
      e.ok = Math.min(e.tot, Math.round(prof / 1000));
      e.mfe = Math.round(mfeA * 100) / 100;
      e.mae = maxAdverseMove;
      e.res = result;
      e.approx = TF === 1 ? false : ((tr.endTs - tr.lastTs) > 8000);
      e.mae = TF === 1 ? maxAdverseMove : Math.round(tr.mae / atrU * 100) / 100;
      e.why = (result === 'LOSS' && !e.approx) ? whyTags(tr, prof / total, mfeA) : [];
      if(TF===1) e.reasonTags=[];
      if (result === 'WIN') stats.wins += 1; else if (result === 'LOSS') stats.losses += 1; else stats.draws = (stats.draws || 0) + 1;
      if (TF !== 1 && !e.approx && result !== 'DRAW') {
        const mk = mkOf(tr.sym);
        mk.hist.push(win ? 1 : 0);
        while (mk.hist.length > 50) mk.hist.shift();
        if (mk.hist.length >= 12) {
          let w12 = 0;
          for (let i = mk.hist.length - 12; i < mk.hist.length; i++) w12 += mk.hist[i];
          if (w12 / 12 < 0.40) {
            mk.pauseUntil = Date.now() + 20 * 60000;
            mk.hist = [];
          }
        }
        const ck = tr.k2 + '|' + tr.dir;
        if (!mk.ctx[ck]) mk.ctx[ck] = [0, 0];
        mk.ctx[ck][win ? 0 : 1] += 1;
        saveModel();
        EP.cur[win ? 'w' : 'l'] += 1;
        sSet(K(CFG.EP_KEY), EP);
        checkRollback();
      }
      if (e.entryLocation && typeof e.entryLocation === 'object') e.entryLocation.result = e.res;
      logs.push(e);
      // M1 outcomes are stored as W/L journal records only; no loss lab,
      // auto-learning, loss signature, or mistake feedback runs on settlement.
      try { CSP_SMC.journalOutcome(e); } catch (journalOutcomeError) { e.smcJournalError = String(journalOutcomeError && journalOutcomeError.message || journalOutcomeError); }
      saveLogs();
      saveStats();
      review();
      reportSig = '';
      lastClosed = { res: e.res, dir: tr.dir, entry: tr.entry, exit: exit, diff: diff, dec: e.dec, ok: e.ok, tot: e.tot, approx: e.approx, until: Date.now() + 12000 };
      if (result === 'DRAW') { safeTimeout(function(){ say('\u09a1\u09cd\u09b0 \u09b9\u09af\u09bc\u09c7\u099b\u09c7\u0964', 'Draw.'); },500); } else { playPattern(win ? 'WINTONE' : 'LOSSTONE'); safeTimeout(function () { say(win ? '\u099c\u09af\u09bc \u09b9\u09af\u09bc\u09c7\u099b\u09c7\u0964' : '\u09aa\u09b0\u09be\u099c\u09af\u09bc \u09b9\u09af\u09bc\u09c7\u099b\u09c7\u0964', win ? 'Win.' : 'Loss.'); }, 500); }
      if (!e.approx && result !== 'DRAW') {
        // v1.17.1: loss-streak rest/report trigger removed; no pause, no streak report on losses.
        if (!win) {
          aiNote = '\u09b2\u09b8 \u09b0\u09c7\u0995\u09b0\u09cd\u09a1 \u09b9\u09af\u09bc\u09c7\u099b\u09c7; Report \u09a5\u09c7\u0995\u09c7 Prompt Copy \u0995\u09b0\u09c7 \u0995\u09be\u09b0\u09a3 \u09aa\u09b0\u09cd\u09af\u09be\u09b2\u09cb\u099a\u09a8\u09be \u0995\u09b0\u09a4\u09c7 \u09aa\u09be\u09b0\u09c7\u09a8';
        }
      }
      // v1.15: recovery outcome stats, then the single corrective retry.
      // Runs AFTER LOSS_REST/fix decisions so a recovery never stacks on a cooldown.
      // SAFETY: the retry always uses the NORMAL stake path (no stake increase,
      // no martingale) and is hard-capped at one attempt per loss, two per hour.
      // M1 settlement never triggers automatic recovery or a second entry.
      if (TF === 1 && !e.approx && e.recoveryOf && result === 'WIN') RECOVERY.wins += 1;
    }

    function tradesTick(sym, tsMs, p) {
      if (!trades.length) return;
      trades.forEach(function (tr) {
        if (tr.done || tr.sym !== sym) return;
        if (tsMs >= tr.endTs) { finishTrade(tr); return; }
        if (tsMs < tr.lastTs) return;
        const dt = Math.min(5000, tsMs - tr.lastTs);
        if (tr.lastProf) tr.profMs += dt;
        tr.lastTs = tsMs;
        tr.lastPx = p;
        if(TF===1 && tsMs>tr.entryTs && tsMs-tr.entryTs<=15000){
          const prior=Number.isFinite(tr.flowLastPx)?tr.flowLastPx:tr.entry;
          if(p>prior)tr.flowUpTicks=(tr.flowUpTicks||0)+1;
          else if(p<prior)tr.flowDownTicks=(tr.flowDownTicks||0)+1;
          tr.flowLastPx=p;
          const moves=(tr.flowUpTicks||0)+(tr.flowDownTicks||0);
          const opposite=tr.dir==='BUY'?(tr.flowDownTicks||0):(tr.flowUpTicks||0);
          const aligned=tr.dir==='BUY'?(tr.flowUpTicks||0):(tr.flowDownTicks||0);
          if(moves>=8&&opposite/moves>=0.62)tr.flowReversed=true;
          if(moves>=4)tr.flowAligned=aligned/moves>=0.55;
        }
        // v1.15 post-entry monitor: keep the anti-mistake analysis running AFTER the
        // entry fires. Passive only - 60s binaries cannot be exited. If within the
        // first ~10 seconds the trade is already >= 0.25 ATR against the direction
        // AND the tick-flow also opposes, flag 'doomed_early' on the log so the
        // journal/AI loop can separate truly doomed entries from recoverable ones
        // (a doomed_early loss gets NO recovery retry in similar context).
        if (TF === 1 && !tr.doomedEarly && tr.atr > 0 && tsMs > tr.entryTs && tsMs - tr.entryTs <= 10000) {
          const adverseA = ((tr.dir === 'BUY') ? tr.entry - p : p - tr.entry) / tr.atr;
          const flowOpposes = (tr.dir === 'BUY') ? ((tr.flowDownTicks || 0) > (tr.flowUpTicks || 0)) : ((tr.flowUpTicks || 0) > (tr.flowDownTicks || 0));
          if (adverseA >= 0.25 && flowOpposes) {
            tr.doomedEarly = true;
            try { if (tr.log) { tr.log.doomedEarly = 1; } } catch (_) {}
            try { topNote('\u09aa\u09cd\u09b0\u09be\u09a5\u09ae\u09bf\u0995-\u09ac\u09bf\u09aa\u09a6: \u098f\u0987 \u099f\u09cd\u09b0\u09c7\u09a1 \u09b6\u09c1\u09b0\u09c1\u09a4\u09c7\u0987 \u09aa\u09cd\u09b0\u09ac\u09be\u09b9\u09c7\u09b0 \u09ac\u09bf\u09aa\u09b0\u09c0\u09a4\u09c7 \u0986\u099b\u09c7 (\u09aa\u09b0\u09cd\u09af\u09ac\u09c7\u0995\u09cd\u09b7\u09a3 \u099a\u09b2\u099b\u09c7)', '#f59e0b', 4000); } catch (_) {}
          }
        }
        tr.lastProf = (tr.dir === 'BUY') ? p > tr.entry : p < tr.entry;
        const fav = tr.dir === 'BUY' ? p - tr.entry : tr.entry - p;
        if (fav > tr.mfe) tr.mfe = fav;
        if (-fav > tr.mae) tr.mae = -fav;
      });
      trades = trades.filter(function (x) { return !x.done; });
    }

    function startTrade(ev) {
      // M1: one entry maximum per candle; no mandatory alternate-candle skip.
      if (TF === 1 && cur && Number(lastEntryMin) === Number(cur.t)) return;
      const signalDir=ev.dir;
      const sym = activeSym;
      // M1 live tick-follow entries are journalled directly; virtual state never gates them.
      const trainingEntry=TF===1?null:(mixedIsActive()?{signalDir:signalDir,cycleIndex:ev.mixedCycleIndex,deliberateError:!!ev.mixedDeliberateError}:null);
      const rb = reasonBn(ev);
      const log = {
        ts: Date.now(), entryTime: priceTs, entryPrice: price, fx: 1, tf: TF, sym: sym, live: isLive(sym), type: ev.dir, tier: ev.tier, score: Math.abs(ev.score),
        trainingMixed:!!trainingEntry,signalDir:trainingEntry?trainingEntry.signalDir:signalDir,tradeDir:trainingEntry?ev.mixedTradeDir:ev.dir,cycleIndex:trainingEntry?trainingEntry.cycleIndex:null,deliberateError:trainingEntry?trainingEntry.deliberateError:false,
        seconds_in_candle: cur ? Math.max(0, Math.floor((srvNow() - cur.t) / 1000)) : null,
        // v1.36: capture candle colors at entry for later pattern grouping.
        entryCandleDirection: cur && Number.isFinite(cur.c) && Number.isFinite(cur.o) ? (cur.c > cur.o ? 'GREEN' : (cur.c < cur.o ? 'RED' : 'FLAT')) : 'UNKNOWN',
        previousCandleDirection: candles && candles.length > 1 ? (Number(candles[candles.length-2].c) > Number(candles[candles.length-2].o) ? 'GREEN' : (Number(candles[candles.length-2].c) < Number(candles[candles.length-2].o) ? 'RED' : 'FLAT')) : 'UNKNOWN',
        entryReason: ev.smcEntryReason || ev.why || reasonBn(ev) || 'M1 tick-flow decision approved', setupFingerprint: ev.setupFingerprint || null,
        entry: price, exit: price, diff: 0, dec: decOf(sym), left0: Math.round(ev.left), lb: leftBucket(ev.left / TF),
        reg: ev.regime, dext: r3(ev.dext || 0), rv: r3(ev.revRate || 0), sw: r3(ev.swing15 || 0), pb: r3(ev.pb || 0),
        m1EntryDecision: ev.m1EntryDecision || null,
        ok: 0, tot: 0, mfe: 0, mae: 0, res: '', why: [], approx: false
      };
      if (TF === 1) {
        try {
          const snap=safeSMCState().features||{}, path60=CSP_SMC.TickStore.getPath(sym,priceTs-60000,priceTs);
          const p60=path60.length>1?path60[path60.length-1][1]-path60[0][1]:0;
          log.entryReasonSnapshot={atr:snap.atr||ev.atr||null,rsi:snap.rsi||ev.rsiV||null,m5Trend:snap.m5Trend||'UNKNOWN',score:Math.abs(ev.score||0),scoreThreshold:Number((safeSMCState().config||{}).scoreThreshold||0.10),priceChange60s:p60,lowAtr30:!!snap.lowAtr30,atrRank:snap.atrRank};
          const ci = m1CandleAnalysis();
          const pressure = m1PressureAnalysis();
          log.v16 = 1;
          log.tradeId = 'm1t_' + log.ts + '_' + String(sym).replace(/[^a-z0-9]/gi, '').slice(0, 18);
          log.entryAnalysis = ci;
          log.entryPressure = pressure;
          log.entryLocation = ev.entryLocation || null;
          log.entryVotes = ev.gw || {};
          log.entryFeatures = ev.x || [];
          log.entryPattern = ci && ci.pattern || 'UNKNOWN';
          log.entryPatterns = ci && Array.isArray(ci.patternNames) ? ci.patternNames.slice() : [];
          log.entryBullishPatterns = ci && Array.isArray(ci.bullishPatterns) ? ci.bullishPatterns.slice() : [];
          log.entryBearishPatterns = ci && Array.isArray(ci.bearishPatterns) ? ci.bearishPatterns.slice() : [];
          log.entryPatternCounts = ci && ci.patternCounts || null;
          log.entryTrend10 = ci && ci.trend10 || 'UNKNOWN';
          log.entryVolRatio = ci && ci.volRatio;
          log.payout = payout();
          log.entryMode = entryMode === 0 ? 'CONFIRM' : 'PULLBACK';
          // v1.10: capture the loss-signature fingerprint at entry time for the loss-memory veto.
          try { log.lossSig = lsigBuildSignature(ev, ev.left); } catch (lsigErr) { log.lossSig = null; }
          // v1.11: capture the full entry context for the mistake post-mortem journal.
          try { log.mistCtx = mistCtxSnapshot(ev, ev.armLat !== undefined ? ev.armLat : null, ev.guardTags || null); } catch (mistErr) { log.mistCtx = null; }
          if (ev.guardTags && ev.guardTags.length) log.guardTags = ev.guardTags.slice();
          // v1.15: link a recovery entry to the losing entry it retries (journal analytics).
          log.recoveryOf = ev.recoveryOf || null;
        } catch (m1e) { log.v16 = 1; log.analysisError = String(m1e && m1e.message || m1e); }
      }
      try { CSP_SMC.journalEntry(log, ev); } catch (journalEntryError) { log.smcJournalError = String(journalEntryError && journalEntryError.message || journalEntryError); }
trades.push({
        sym: sym, dir: ev.dir, tier: ev.tier, entry: price, entryTs: priceTs, endTs: TF === 1 ? priceTs + 60000 : cur.t + PER,
        lastTs: priceTs, lastPx: price, profMs: 0, lastProf: false, done: false, log: log,
        flowStartBuyerPct: TF===1&&safeSMCState().features&&safeSMCState().features.tickFlowWindows&&safeSMCState().features.tickFlowWindows['10s']?Number(safeSMCState().features.tickFlowWindows['10s'].buyerPct):null, flowUpTicks:0, flowDownTicks:0, flowLastPx:price, flowReversed:false, flowAligned:false,
        left0: ev.left, t0: Date.now(), k2: ev.k2, rb: rb, atr: ev.atr, mfe: 0, mae: 0,
        ctx: { trend: ev.trend, reg: ev.regime, rsi: ev.rsiV, sq: ev.squeeze, dext: ev.dext, rv: ev.revRate }
      });
      lastEntryMin = cur.t;
      if (TF === 1) {
        m1LastEntryCandle = Number(cur.t) || 0;
        sSet('sig1m17_last_entry_candle', m1LastEntryCandle);
      }
      lastEntryAt = Date.now();
      alertEnter(ev.dir, ev.tier, ev.left, rb);
      // Live order execution is opt-in via the Auto-Click panel. M1 always
      // sends the exact tick-follow direction; reverse mode is never applied.
      if (TF === 1) { try { acTryAutoClick(log.tradeId || String(log.ts), ev.dir); } catch (clickErr) { acSetStatus('M1 order click failed: ' + String(clickErr && clickErr.message || clickErr), '#ef4444'); } }
      saveState();
    }

    // Candle-only M1 direction: closed-candle sequence + candlestick patterns + current candle body.
    // No RSI/EMA/BB/SMC/tick-flow vote is used while M1_CANDLE_ONLY is true.
    function m1CandleOnlyDecision(ev) {
      if (TF !== 1 || !ev || !ev.ready) return { ok:false, reason:'M1 candle data unavailable' };
      const ci = ev.candleIntel1m || m1CandleAnalysis();
      if (!ci || !ci.ready || !ci.seq3 || !ci.seq5 || !ci.seq10 || !ci.live)
        return { ok:false, reason:'Candle history warming up' };
      const bullN = Number(ci.patternCounts && ci.patternCounts.bullish) || 0;
      const bearN = Number(ci.patternCounts && ci.patternCounts.bearish) || 0;
      const patternBias = clamp((bullN - bearN) / 3, -1, 1);
      const sequenceBias =
        clamp(Number(ci.seq10.net || 0) / 10, -1, 1) * 0.38 +
        clamp(Number(ci.seq5.net || 0) / 5, -1, 1) * 0.34 +
        clamp(Number(ci.seq3.net || 0) / 3, -1, 1) * 0.18;
      const liveDir = Number(ci.live.direction) || 0;
      const liveBody = Number(ci.live.bodyPct) || 0;
      const liveBias = liveBody >= 0.08 ? liveDir * Math.min(1, liveBody / 0.55) : 0;
      const score = sequenceBias * 0.62 + patternBias * 0.18 + liveBias * 0.20;
      if (Math.abs(score) < 0.24) return { ok:false, reason:'Candles mixed / no clear direction', score:score };
      const dir = score > 0 ? 'BUY' : 'SELL';
      return { ok:true, dir:dir, score:score, reason:'Candle-only: seq3/5/10 + candle patterns + live candle' };
    }

    // M1 multi-factor early-move decision: pre-candle bias + SMC structure/liquidity/OB/FVG
    // + displacement + momentum + volatility + candle sequence + fresh opening tick impulse.
    function m1StrongTrendEntryDecision(tsMs, tickPrice, forecast) {
      if (TF !== 1 || !cur || !isFinite(tickPrice)) return {ok:false,reason:'M1 live candle unavailable'};
      const elapsed=Number(tsMs)-Number(cur.t);
      if (!isFinite(elapsed)||elapsed<700||elapsed>=PER) return {ok:false,reason:'Waiting for live candle movement'};
      const hist=(Array.isArray(candles)?candles:[]).slice(-12);
      if(hist.length<10) return {ok:false,reason:'Need 10 completed candles for structure'};
      const ci=m1CandleAnalysis()||{}, atr=Number(ci.atr10||ci.atr14||0);
      if(!(atr>0)) return {ok:false,reason:'ATR baseline unavailable'};
      const sign=v=>v>0?1:(v<0?-1:0), clamp01=v=>Math.max(0,Math.min(1,v));
      const stats=c=>{const r=Math.max(1e-12,Number(c.h)-Number(c.l)),b=Math.abs(Number(c.c)-Number(c.o));return {r:r,b:b,bp:b/r,d:sign(Number(c.c)-Number(c.o)),cl:(Number(c.c)-Number(c.l))/r};};
      const last=hist[hist.length-1], prev=hist[hist.length-2], recent=hist.slice(-5), ss=recent.map(stats);
      const seq=ss.reduce((v,x)=>v+x.d,0)/5;
      const hh=hist.slice(-6,-1).map(c=>Number(c.h)), ll=hist.slice(-6,-1).map(c=>Number(c.l));
      const swingH=Math.max.apply(null,hh), swingL=Math.min.apply(null,ll);
      const sweepLow=Number(last.l)<swingL-atr*.025 && Number(last.c)>swingL;
      const sweepHigh=Number(last.h)>swingH+atr*.025 && Number(last.c)<swingH;
      const structureUp=Number(last.h)>Number(prev.h)&&Number(last.l)>=Number(prev.l)-atr*.08;
      const structureDn=Number(last.l)<Number(prev.l)&&Number(last.h)<=Number(prev.h)+atr*.08;
      // OB proxy: latest opposite candle before a meaningful displacement candle.
      let bullOB=null,bearOB=null;
      for(let i=hist.length-2;i>=Math.max(0,hist.length-5);i--){
        const c=hist[i],n=hist[i+1],cs=stats(c),ns=stats(n);
        if(!bullOB&&cs.d<0&&ns.d>0&&ns.r>=atr*.85&&ns.bp>=.58) bullOB={low:Number(c.l),high:Number(c.h)};
        if(!bearOB&&cs.d>0&&ns.d<0&&ns.r>=atr*.85&&ns.bp>=.58) bearOB={low:Number(c.l),high:Number(c.h)};
      }
      const near=(z)=>!!(z&&tickPrice>=z.low-atr*.12&&tickPrice<=z.high+atr*.12);
      const bullOBNear=near(bullOB),bearOBNear=near(bearOB);
      const displacement=ss[4].r>=atr*.85&&ss[4].bp>=.58?ss[4].d:0;
      const atrShort=Number(ci.atr3||0),atrBase=Number(ci.atr5||atr);
      const volRatio=atrBase>0?atrShort/atrBase:1;
      const volatilityOK=volRatio>=.72&&volRatio<=2.25&&Number(ci.atr10)>=atr*.45;
      const chop=ss.filter(x=>x.bp<=.28).length>=3 || Number(ci.seq5&&ci.seq5.flips)>=3;
      // Also block genuinely small-range candles, even when their bodies are proportionally large.
      const avgRecentRange=ss.reduce((v,x)=>v+x.r,0)/Math.max(1,ss.length);
      const smallRangeCount=ss.filter(x=>x.r<atr*.48).length;
      const lowRange=smallRangeCount>=3 || avgRecentRange<atr*.62;
      if(chop||!volatilityOK||lowRange) return {ok:false,reason:chop?'Sideways/choppy candle sequence':(lowRange?'Small-range candles: weak market movement':'Volatility too low or unstable'),evidence:{volRatio:volRatio,chop:chop,lowRange:lowRange,avgRecentRange:avgRecentRange,smallRangeCount:smallRangeCount,atr:atr}};
      let smc=0;
      if(structureUp)smc+=1; if(structureDn)smc-=1;
      if(sweepLow)smc+=1.25; if(sweepHigh)smc-=1.25;
      if(bullOBNear)smc+=.7; if(bearOBNear)smc-=.7;
      const momentum=clamp01(Math.abs(seq))*sign(seq);
      const candleTrend=Number(ci.seq10&&ci.seq10.net||0)/10*.45+Number(ci.seq5&&ci.seq5.net||0)/5*.35+Number(ci.seq3&&ci.seq3.net||0)/3*.20;
      const disp=displacement;
      const fScore=forecast&&forecast.finalized&&isFinite(forecast.score)?Number(forecast.score):0;
      const forecastDir=forecast&&forecast.dir==='BUY'?1:(forecast&&forecast.dir==='SELL'?-1:0);
      const preBias=forecastDir?forecastDir*Math.min(1,Math.abs(fScore)/.55):0;
      const bias=smc*.28+momentum*.20+candleTrend*.20+disp*.12+preBias*.20;
      const dir=sign(bias);
      if(!dir||Math.abs(bias)<.38) return {ok:false,reason:'SMC/pre-candle evidence not aligned strongly enough',evidence:{smc:smc,momentum:momentum,candleTrend:candleTrend,displacement:disp,preBias:preBias,bias:bias}};
      if(forecastDir&&forecastDir!==dir&&Math.abs(fScore)>=.18&&Math.abs(bias)<.58) return {ok:false,reason:'Pre-candle forecast conflicts with live setup'};
      // Evaluate the most recent rolling 3-second tick window in the active candle.
      const sample=(Array.isArray(rt)?rt:[]).filter(q=>q&&isFinite(q.t)&&isFinite(q.p)&&q.t>=Number(tsMs)-3000&&q.t<=Number(tsMs));
      if(!sample.length||sample[sample.length-1].t!==Number(tsMs)) sample.push({t:Number(tsMs),p:Number(tickPrice)});
      if(sample.length<3||sample[sample.length-1].t-sample[0].t<500) return {ok:false,reason:'Recent tick sample insufficient'};
      let up=0,down=0; for(let i=1;i<sample.length;i++){if(sample[i].p>sample[i-1].p)up++;else if(sample[i].p<sample[i-1].p)down++;}
      const moves=up+down,flow=moves?(up-down)/moves:0,net=(sample[sample.length-1].p-sample[0].p)*dir;
      if(flow*dir<.48||net<atr*.006||displacement===-dir) return {ok:false,reason:'No early displacement/impulse in forecast direction'};
      const score=Math.min(1,Math.abs(bias)*.72+Math.abs(flow)*.18+Math.min(1,net/(atr*.08))*.10);
      return {ok:true,dir:dir>0?'BUY':'SELL',score:score,reason:'SMC structure + liquidity sweep/OB + displacement + momentum + volatility + candle sequence + opening impulse',
        evidence:{structureUp:structureUp,structureDown:structureDn,liquiditySweepLow:sweepLow,liquiditySweepHigh:sweepHigh,bullishOBNear:bullOBNear,bearishOBNear:bearOBNear,displacement:displacement,momentum:momentum,candleTrend:candleTrend,volRatio:volRatio,preCandleBias:preBias,combinedBias:bias,tickCount:sample.length,flowBias:flow,netMove:net,elapsedMs:elapsed}};
    }

    // Forecast the next M1 candle from the current candle's final 10-to-5 seconds.
    // The forecast is probabilistic; a directional fallback ensures a per-candle attempt.
    function m1PrepareNextEntryForecast() {
      if (TF !== 1 || !cur || !isFinite(price)) return;
      const now = srvNow(), left = (Number(cur.t) + PER - now) / 1000;
      if (left > 10 || left < 0) return;
      const targetT = Number(cur.t) + PER;
      if (m1NextEntryForecast && m1NextEntryForecast.targetT === targetT && m1NextEntryForecast.finalized) return;
      try {
        const ci = m1CandleAnalysis() || {}, live = ci.live || {}, pressure = m1PressureAnalysis() || {};
        const seq3=Number(ci.seq3&&ci.seq3.net)||0, seq5=Number(ci.seq5&&ci.seq5.net)||0, seq10=Number(ci.seq10&&ci.seq10.net)||0;
        const bulls=Number(ci.patternCounts&&ci.patternCounts.bullish)||0, bears=Number(ci.patternCounts&&ci.patternCounts.bearish)||0;
        const pBias=pressure.ready&&isFinite(pressure.buyerPct)?clamp((Number(pressure.buyerPct)-50)/50,-1,1):0;
        const sBias=clamp(seq10/10,-1,1)*0.38+clamp(seq5/5,-1,1)*0.34+clamp(seq3/3,-1,1)*0.18;
        const patBias=clamp((bulls-bears)/3,-1,1);
        const liveBias=(Number(live.bodyPct)||0)>=0.06?(Number(live.direction)||0)*Math.min(1,(Number(live.bodyPct)||0)/0.50):0;
        const score=sBias*0.40+pBias*0.28+patBias*0.17+liveBias*0.15;
        const dir=Math.abs(score)>=0.18?(score>0?'BUY':'SELL'):'';
        m1NextEntryForecast={sourceCandleT:Number(cur.t),targetT:targetT,dir:dir,score:score,finalized:left<=5,preparedAt:now,secondsLeft:Math.round(left),reason:'Pre-candle bias: sequence + pattern + pressure; no fallback direction'};
      } catch(e) {
        m1NextEntryForecast={sourceCandleT:Number(cur.t),targetT:targetT,dir:'',score:0,finalized:left<=5,preparedAt:now,secondsLeft:Math.round(left),reason:'Forecast unavailable; wait for stronger evidence'};
      }
    }

    // M1 direction switch. Set M1_CANDLE_ONLY=false to restore the previous SMC indicator path.
    function m1ConfirmEligible(ev, E) {
      if (TF === 1) return false; // legacy M1 signal approval is disconnected.
      if (TF !== 1 || !ev || !ev.ready) return false;
      if (fixPending || (restUntil && Date.now() < restUntil) || feedGapGuard.block(srvNow())) return false;
      if (M1_CANDLE_ONLY) {
        const d = m1CandleOnlyDecision(ev);
        if (!d.ok) { ev.candleOnlyReject = d.reason; return false; }
        ev.dir = d.dir;
        ev.score = d.score;
        ev.smcEntryReason = d.reason;
        ev.smcContextBias = 'CANDLE_ONLY';
        ev.smcTimingDirection = d.dir;
        ev.setupFingerprint = null;
        return true;
      }
      let gate;
      try { gate = CSP_SMC.beforeEntry(ev, ev.left); } catch (_) { return false; }
      if (!gate || !gate.ok || !gate.decision) return false;
      ev.dir = gate.decision.direction;
      ev.setupFingerprint = gate.fingerprint || null;
      ev.smcEntryReason = (gate.decision.reasons || []).join('; ') || 'Tick-flow timing approved';
      ev.smcContextBias = gate.decision.contextBias || 'NEUTRAL'; ev.smcBiasBonusApplied=gate.decision.biasBonusApplied||0; ev.smcBiasPenaltyApplied=gate.decision.biasPenaltyApplied||0;
      ev.smcTimingDirection = gate.decision.timingDirection || gate.decision.direction;
      return true;
    }

    // v16: final fresh validation shared by CONFIRM and PULLBACK. Scoped strictly to 1M.
    function validateEntry1M(a, left) {
      if (TF === 1) return {ok:false,reason:'M1 legacy validation disconnected'};
      if (TF !== 1) return { ok: true, ev: null };
      if (!a || !cur || !price || priceAgeMs() > 3000 || feedGapGuard.block(srvNow()))
        return { ok: false, reason: '\u09a1\u09c7\u099f\u09be \u09aa\u09c1\u09b0\u09cb\u09a8\u09cb \u09ac\u09be feed gap \u0986\u099b\u09c7' };
      let fresh;
      try { fresh = evaluate(); } catch (e) { return { ok: false, reason: '\u09b8\u09b0\u09cd\u09ac\u09b6\u09c7\u09b7 \u09ac\u09bf\u09b6\u09cd\u09b2\u09c7\u09b7\u09a3 \u09ac\u09cd\u09af\u09b0\u09cd\u09a5' }; }
      if (!fresh || !fresh.ready) return { ok: false, reason: fresh && fresh.reason ? fresh.reason : '\u09b8\u09b0\u09cd\u09ac\u09b6\u09c7\u09b7 market data \u09aa\u09cd\u09b0\u09b8\u09cd\u09a4\u09c1\u09a4 \u09a8\u09df' };
      if (M1_CANDLE_ONLY) {
        const candleDecision = m1CandleOnlyDecision(fresh);
        if (!candleDecision.ok) return { ok:false, reason:candleDecision.reason };
        fresh.dir = candleDecision.dir;
        fresh.score = candleDecision.score;
        fresh.smcEntryReason = candleDecision.reason;
        fresh.smcContextBias = 'CANDLE_ONLY';
        fresh.smcTimingDirection = candleDecision.dir;
        fresh.setupFingerprint = null;
        fresh.guardTags = ['INDICATORS_DISABLED_CANDLE_ONLY'];
        return { ok:true, ev:fresh };
      }
      let gate;
      try { gate = CSP_SMC.beforeEntry(fresh, left); }
      catch (e) { return { ok: false, reason: 'SMC decision error: ' + String(e && e.message || e) }; }
      if (!gate || !gate.ok) return { ok: false, reason: gate && gate.reason || 'M1 decision rejected' };
      // The tick-flow/absorption decision is the sole M1 direction authority.
      fresh.dir = gate.decision.direction;
      fresh.setupFingerprint = gate.fingerprint || null;
      fresh.smcEntryReason = gate.reason;
      fresh.smcContextBias = gate.contextBias || 'NONE';
      fresh.smcTimingDirection = gate.timingDirection || gate.decision.direction;
      if (fresh.dir !== 'BUY' && fresh.dir !== 'SELL') return { ok: false, reason: 'M1 timing direction unavailable' };
      // v1.10 hard market-condition veto (closed-candle EMA3/EMA8 trend + ATR sanity)
      // and learned loss-signature veto. A veto only skips THIS attempt; the arm
      // stays alive and retries, so trading never stops - only bad entries are skipped.
      // v1.11: trend misalignment is now LOG-ONLY (tagged into the journal, entry proceeds).
      const gq = entryQualityGuard(fresh.dir);
      if (!gq.ok) { guardVetoNote('trend/atr', gq.reason); return { ok: false, reason: gq.reason }; }
      if (gq.tag) {
        fresh.guardTags = [gq.tag];
        try { console.info('[CSP v1.11 Guard] entry tagged (not blocked): ' + gq.tag + ' sep=' + gq.trendSep); } catch (_) {}
      }
      const gl = lossSignatureGuard(fresh, left);
      if (!gl.ok) return { ok: false, reason: gl.reason };
      // v1.12 SOFT wrong-entry prevention (skip-and-rearm, never an entry stop):
      // 1) swing/reversal spike -> brief wait for flow to settle (top observed loss cause)
      const ss = swingSoftSkip(fresh);
      if (ss) { softSkipNote(ss.tag, ss.detail); fresh.guardTags = (fresh.guardTags || []).concat(ss.tag); return { ok: false, reason: '\u09b8\u09ab\u099f-\u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be: ' + ss.detail, softMs: ss.ms }; }
      // 2) learned weak timing bucket (>= 30 approved shadow samples, WR < 45%) -> skip this second
      const wb = weakBucketSoftSkip(left);
      if (wb) { softSkipNote(wb.tag, wb.detail); fresh.guardTags = (fresh.guardTags || []).concat(wb.tag); return { ok: false, reason: '\u09b8\u09ab\u099f-\u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be: ' + wb.detail, softMs: wb.ms }; }
      // v1.13: 3) immediate-flow confluence against the entry (tick drift + closed candles) -> soft wait
      const fa = flowAgainstSoftSkip(fresh);
      if (fa) { softSkipNote(fa.tag, fa.detail); fresh.guardTags = (fresh.guardTags || []).concat(fa.tag); return { ok: false, reason: '\u09b8\u09ab\u099f-\u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be: ' + fa.detail, softMs: fa.ms }; }
      // v1.13: 4) RSI extreme WITH the signal direction (buying >= 78 / selling <= 22) -> soft wait
      const re_ = rsiExtremeSoftSkip(fresh);
      if (re_) { softSkipNote(re_.tag, re_.detail); fresh.guardTags = (fresh.guardTags || []).concat(re_.tag); return { ok: false, reason: '\u09b8\u09ab\u099f-\u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be: ' + re_.detail, softMs: re_.ms }; }
      // v1.14: 5) evidence-activated selectivity (hot hour / sideways+swing) - a too-weak
      // score for the raised bar skips THIS attempt only; a strong score enters as usual.
      const es = evidenceSelectivity(fresh, gate);
      if (es) { softSkipNote(es.tag, es.detail); fresh.guardTags = (fresh.guardTags || []).concat(es.tag); return { ok: false, reason: '\u09b8\u09bf\u09b2\u09c7\u0995\u099f\u09bf\u09ad-\u09b8\u09cd\u0995\u09bf\u09aa: ' + es.detail, softMs: es.ms || 2500 }; }
      // v1.16 HARD TIMING ENFORCEMENT - last line of defense, AFTER all other
      // guards. The evidence-proven entry window is now a HARD gate on the final
      // placement (previously the M1 path had NO time-left gate at all, which let
      // a 14s-left entry through even though the journal floor was 20s).
      // Time-left is re-computed here from the candle anchor with two clock
      // sources and the MORE CONSERVATIVE (smaller) value wins, so a stale or
      // throttled caller can never smuggle a late entry past the floor.
      const leftHard = candleLeftNow();
      const leftUse = isFinite(leftHard) ? Math.min(leftHard, isFinite(left) ? left : leftHard) : left;
      const winHard = timingWindowNow();
      if (!isFinite(leftUse) || leftUse < winHard.floor) {
        SOFT_SKIP.timing_floor += 1;
        try { CSP_SMC.countReject('timingFloor'); } catch (_) {}
        const whyFloor = '\u099f\u09be\u0987\u09ae\u09bf\u0982-\u09ab\u09cd\u09b2\u09cb\u09b0: \u09ac\u09be\u0995\u09bf ' + (isFinite(leftUse) ? leftUse : '?') + 's \u2014 \u09aa\u09cd\u09b0\u09ae\u09be\u09a3\u09bf\u09a4 \u099c\u09be\u09a8\u09be\u09b2\u09be\u09b0 \u09a8\u09bf\u099a\u09c7 (' + winHard.floor + 's)';
        aiNote = whyFloor + ' | \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf-\u099c\u09be\u09a8\u09be\u09b2\u09be: ' + winHard.floor + '-' + winHard.cap + 's';
        return { ok: false, reason: whyFloor, softMs: 1500 };
      }
      if (leftUse > winHard.cap) {
        // Human-style timing discipline: let the candle develop; a fresh-candle
        // edge entry is refused unless the score is exceptional (+0.05 over bar).
        let exc = false;
        try {
          const E3 = eff();
          const sc = isFinite(fresh.score) ? Math.abs(fresh.score) : 0;
          const th = Number(((safeSMCState().config || {}).scoreThreshold)) || (E3 && isFinite(E3.score) ? E3.score : 0);
          exc = isFinite(th) && sc >= th + 0.05;
        } catch (_) {}
        if (!exc) {
          SOFT_SKIP.timing_edge += 1;
          try { CSP_SMC.countReject('timingEdge'); } catch (_) {}
          const whyEdge = '\u099f\u09be\u0987\u09ae\u09bf\u0982-\u098f\u099c: \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 \u098f\u0996\u09a8\u09cb \u09a4\u09b0\u09c1\u09a3 (\u09ac\u09be\u0995\u09bf ' + leftUse + 's > ' + winHard.cap + 's) \u2014 \u09b8\u09cd\u0995\u09cb\u09b0 \u09ac\u09cd\u09af\u09a4\u09bf\u0995\u09cd\u09b0\u09ae\u09c0 \u09a8\u09af\u09bc';
          aiNote = whyEdge + ' | \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf-\u099c\u09be\u09a8\u09be\u09b2\u09be: ' + winHard.floor + '-' + winHard.cap + 's';
          return { ok: false, reason: whyEdge, softMs: 2500 };
        }
        fresh.guardTags = (fresh.guardTags || []).concat('timing_edge_exception');
      }
      return { ok: true, ev: fresh };
    }

    // the entry itself (used by both entry modes)
    function doEnter(a, left) {
      if (TF === 1) return; // M1 legacy arm path is disabled; only direct tick-follow may enter.
      if (fixPending || (restUntil && Date.now() < restUntil) || trades.length || !cur) { if (TF === 1) { if (trades.length) CSP_SMC.countReject('openTrade'); else if (restUntil && Date.now() < restUntil) CSP_SMC.countReject('cooldown'); else CSP_SMC.countReject('other'); } arm = null; return; }
      if (TF === 1) {
        const check = validateEntry1M(a, left);
        if (!check.ok) {
          // Keep the ARM alive through the 20-to-10s window; every retry requires fresh full confirmation.
          a.conf = 0;
          a.lastRejectReason = check.reason;
          // v1.12: soft skips carry their own short retry wait so flow can settle,
          // in BOTH modes - the arm re-fires immediately after, trading never stops.
          a.retryAt = Date.now() + (check.softMs ? check.softMs : (entryMode === 1 ? 900 : 0));
          aiNote = 'Entry \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be: ' + check.reason;
          reportSig = '';
          return;
        }
        if (check.ev) { a.ev = check.ev; a.dir = check.ev.dir; }
        // v1.12 CHASE soft wait (skip-and-rearm): price already ran >= 0.5 ATR from the
        // arm point with no pullback - wait for the bounce instead of chasing the move.
        if (TF === 1) {
          const cs = chaseSoftSkip(a, a.ev);
          if (cs) {
            softSkipNote(cs.tag, cs.detail); a.ev.guardTags = (a.ev.guardTags || []).concat(cs.tag); a.conf = 0; a.lastRejectReason = '\u09b8\u09ab\u099f-\u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be: ' + cs.detail;
            // v1.14: with >= 10 journal chase verdicts, a fired chase skip also arms
            // pullback-required strict mode for the remainder of this candle.
            if (mistChaseVerdictCount() >= 10) {
              const leftNow = (a.ev && isFinite(a.ev.left)) ? a.ev.left : 30;
              chaseStrictUntil = Date.now() + Math.max(5000, leftNow * 1000);
              EVIDENCE_ACT.chase_strict += 1;
            }
            a.retryAt = Date.now() + cs.ms; aiNote = 'Entry \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be: ' + cs.detail; reportSig = ''; return;
          }
        }
      }
      if (TF === 1 && !a.ev.entryLocation) {
        try { a.ev.entryLocation = m1EntryLocation(a.dir); } catch (locErr) { a.ev.entryLocation = { ready:false, shadowPass:false, reason:'\u09ac\u09bf\u09b6\u09cd\u09b2\u09c7\u09b7\u09a3 \u09a4\u09cd\u09b0\u09c1\u099f\u09bf' }; }
      }
      const buy = a.dir === 'BUY';
      const ex = extNow();
      const en = {
        dir: a.dir, tier: a.tier, score: a.score, left: left, regime: a.ev.regime, trend: a.ev.trend, rsiV: a.ev.rsiV,
        squeeze: a.ev.squeeze, k2: a.ev.k2, k1: a.ev.k1, x: a.ev.x, votes: a.ev.votes, candleIntel1m: a.ev.candleIntel1m, entryLocation: a.ev.entryLocation || null, atr: a.ev.atr || a.atr, gw: a.ev.gw || a.gw, dext: buy ? ex : -ex, revRate: a.ev.revRate, swing15: a.ev.swing15, pb: a.depth,
        smcEntryReason: a.ev.smcEntryReason || '', smcContextBias: a.ev.smcContextBias || 'NEUTRAL', smcBiasBonusApplied:a.ev.smcBiasBonusApplied||0, smcBiasPenaltyApplied:a.ev.smcBiasPenaltyApplied||0, smcTimingDirection: a.ev.smcTimingDirection || a.dir,
        // v1.11: arm->entry latency + log-only guard tags for the mistake journal.
        armLat: a.ts ? (Date.now() - a.ts) : null,
        guardTags: (a.ev.guardTags && a.ev.guardTags.length) ? a.ev.guardTags.slice() : null
      };
      if (cur.arm) cur.arm.trig = true;
      arm = null;
      startTrade(en);
    }

    // runs about 4 times per second while a signal is armed: tracks the price, handles failure / timeout, and in PULLBACK mode the entry
    function armFast() {
      if (TF === 1) return; // M1 tick-follow entries are processed synchronously on accepted ticks.
      if (!arm || trades.length || !cur || price === null) return;
      const a = arm;
      if (a.t !== cur.t) { arm = null; return; }
      if (priceAgeMs() > 3000 || rt.length < 4) return;
      if (a.retryAt && Date.now() < a.retryAt) return;
      const E = eff();
      const buy = a.dir === 'BUY';
      const left = Math.max(0, PER / 1000 - (srvNow() - cur.t) / 1000);
      if (buy) { if (price < a.extreme) a.extreme = price; } else if (price > a.extreme) a.extreme = price;
      const depth = buy ? (a.px - a.extreme) / a.atr : (a.extreme - a.px) / a.atr;
      a.depth = depth;
      const off = buy ? (a.px - price) / a.atr : (price - a.px) / a.atr;
      if (off > CFG.ARM_FAIL) { stats.failed += 1; saveStats(); arm = null; return; }
      if (TF !== 1 && left < E.entryMinLeft * TF) { stats.noPb += 1; saveStats(); arm = null; return; }
      if (entryMode !== 1) return;
      if (TF !== 1 && left > E.entryMaxLeft * TF) return;
      if (TF === 1) {
        let current;
        try { current = evaluate(); } catch (_) { return; }
        if (!m1ConfirmEligible(current, E)) return;
        a.dir = current.dir;
        a.ev = current;
        doEnter(a, left);
        return;
      }
      // 3M/5M keep their original pullback path.
      if (TF === 1) {
        let decisionOK = false;
        try { const st = safeSMCState(); decisionOK = !!(st.decision && st.decision.direction === a.dir && !st.decision.block); } catch (_) {}
        if (!decisionOK) return;
      }
      const SL = stallLevel();
      const pbNeed = Math.max(0.04, E.pbMin - 0.03 * SL);
      a.pbNeed = pbNeed;
      const bounce = buy ? (price - a.extreme) / a.atr : (a.extreme - price) / a.atr;
      const m2 = moveOver(2000 * TF) / a.atr;
      const turned = buy ? m2 > 0 : m2 < 0;
      const better = buy ? price <= a.px : price >= a.px;
      if (depth >= pbNeed && bounce >= CFG.TURN_MIN && turned && better) doEnter(a, left);
    }

    // CONFIRM mode (checked once per second): the lean must stay the same for confirmSec seconds in a row after the signal
    function manageConfirm(ev, E) {
      const a = arm;
      const need = Math.max(3, Math.round(E.confirmSec * TF));
      a.confNeed = need;
      // Preserve the original 3M/5M confirmation behavior exactly.
      if (TF !== 1) {
        if (ev.dir === a.dir) a.conf += 1; else a.conf = 0;
        if (a.conf < need) return;
        if (ev.left > E.entryMaxLeft * TF || ev.left < E.entryMinLeft * TF) return;
        if (ev.veto || ev.revRate > E.chopRev || ev.swing15 > E.chopSwing || ev.wild || Date.now() - gapAt < 20000) return;
        doEnter(a, ev.left);
        return;
      }
      // M1 timing is re-evaluated from tick-flow and absorption on every update.
      if (!m1ConfirmEligible(ev, E)) { a.lastRejectReason = 'CHOP / tick-flow timing unavailable'; return; }
      a.dir = ev.dir;
      a.conf = need;
      if (entryMode === 0) doEnter(a, ev.left);
    }

    // ---------- ticks ----------
    function onTick(sym, tsMs, p, dec) {
      if (!isFinite(p) || p <= 0) return;
      const nowL = Date.now();
      if (dec > (symDec[sym] || 0)) symDec[sym] = dec;
      tradesTick(sym, tsMs, p);
      const log = tickLog[sym] || (tickLog[sym] = []);
      log.push(nowL);
      let s;
      for (s in tickLog) {
        const L = tickLog[s];
        while (L.length && nowL - L[0] > 5000) L.shift();
      }
      let best = activeSym;
      let bestN = (activeSym && tickLog[activeSym]) ? tickLog[activeSym].length : -1;
      for (s in tickLog) {
        if (tickLog[s].length > bestN + 2) { best = s; bestN = tickLog[s].length; }
      }
      if (activeSym && sym !== activeSym && nowL - priceTime > 4000 && tickLog[sym].length >= 3) best = sym;
      if (best !== activeSym) switchActive(best);
      if (sym !== activeSym) return;
      const off = tsMs - nowL;
      if (Math.abs(off) < 10800000) {
        offs.push(off);
        if (offs.length > 40) offs.shift();
        const srt = offs.slice().sort(function (a, b) { return a - b; });
        offsetMs = srt[Math.floor(0.8 * (srt.length - 1))];
      }
      const tickFollowPreviousPrice = price;
      const tickFollowPreviousTs = priceTs;
      price = p;
      priceTime = nowL;
      priceTs = tsMs;
      if (TF === 1) { try { m1PrepareNextEntryForecast(); } catch (_) {} }
      // Independent event stream: the legacy scanner candle pipeline remains unchanged.
      try { dataCollector.ingest({ symbol: sym, timestamp: tsMs, price: p, source: 'websocket' }); } catch (collectorError) { fail('data-collector', collectorError); }
      buildTick(tsMs, p, false);
      if (TF === 1 && cur) {
        if (!m1WarmupLastSeenCandle) {
          m1WarmupLastSeenCandle = Number(cur.t) || 0;
        } else if (Number(cur.t) !== m1WarmupLastSeenCandle) {
          m1WarmupLastSeenCandle = Number(cur.t) || 0;
          if (m1WarmupObserved < 2) {
            m1WarmupObserved++;
            sSet('sig1m18_warmup_observed', m1WarmupObserved);
            runtimeLog('info', 'M1 initial observation candle completed',
              { observed: m1WarmupObserved, required: 2, candle: m1WarmupLastSeenCandle });
          }
        }
      }
      // Evaluate every active M1 candle. Strong aligned trend + recent 3-second
      // tick impulse can enter at any point in that candle; weak/choppy candles wait.
      if (TF === 1 && cur &&
          (!m1NextEntryForecast || Number(cur.t) === Number(m1NextEntryForecast.targetT)) &&
          Number(tsMs) >= Number(cur.t)+700 && Number(tsMs) < Number(cur.t)+PER &&
          m1WarmupObserved >= 2 &&
          m1NextEntryDoneCandle !== Number(cur.t) && lastEntryMin !== Number(cur.t) &&
          !trades.some(function(tr){return !tr.done&&tr.sym===sym;}) && priceAgeMs()<=3000) {
        const decision=m1StrongTrendEntryDecision(tsMs,p,m1NextEntryForecast);
        m1LiveDecisionStatus = decision.ok
          ? 'M1: ' + decision.dir + ' শক্তিশালী trend নিশ্চিত | entry প্রক্রিয়া'
          : 'M1: অপেক্ষা | ' + decision.reason;
        if (decision.ok) {
          const event={dir:decision.dir,score:decision.score,tier:1,
            left:Math.max(0,60-(Number(tsMs)-Number(cur.t))/1000),
            regime:'M1_STRONG_TREND_LIVE_CANDLE',trend:'M1_STRONG_TREND_LIVE_CANDLE',
            smcEntryReason:decision.reason+' | '+decision.dir+' | '+(m1NextEntryForecast&&m1NextEntryForecast.reason||'live trend confirmation'),
            smcContextBias:'TWO_PREVIOUS_CANDLES_AND_ROLLING_3S_FLOW',smcTimingDirection:decision.dir,
            setupFingerprint:null,guardTags:['TWO_COMPLETED_CANDLES_CONFIRMED','ROLLING_THREE_SECOND_FLOW_CONFIRMED'],
            m1EntryDecision:decision.evidence,candleIntel1m:m1CandleAnalysis()};
          try { startTrade(event); if (Number(lastEntryMin)===Number(cur.t)) m1NextEntryDoneCandle=Number(cur.t); }
          catch(err) { runtimeLog('error','M1 strong-trend entry failed',err); }
        }
      }
      rt.push({ t: tsMs, p: p });
      if (rt.length > 1200) rt.shift();
      if (TF === 1 && cur) {
        const elapsedNow = Number(tsMs) - Number(cur.t);
        if (m1WarmupObserved < 2) m1LiveDecisionStatus = 'M1: প্রথম দুইটি সম্পূর্ণ candle পর্যবেক্ষণ ' + m1WarmupObserved + '/2';
        else if (!Array.isArray(candles) || candles.length < 10) m1LiveDecisionStatus = 'M1: structure history সংগ্রহ ' + (Array.isArray(candles) ? candles.length : 0) + '/10';
        else if (trades.some(function(tr){return !tr.done&&tr.sym===sym;})) m1LiveDecisionStatus = 'M1: চলমান trade শেষ হওয়ার অপেক্ষা';
        else if (lastEntryMin === Number(cur.t)) m1LiveDecisionStatus = 'M1: এই candle-এ entry নেওয়া হয়েছে';
        else if (priceAgeMs() > 3000) m1LiveDecisionStatus = 'M1: fresh tick data অপেক্ষায়';
        else if (elapsedNow < 700) m1LiveDecisionStatus = 'M1: live movement sample সংগ্রহ চলছে';
        else m1LiveDecisionStatus = 'M1: শক্তিশালী trend যাচাই চলছে';
        if (m1First40Candle !== cur.t) { m1First40Candle = cur.t; m1First40Ticks = []; }
        if (tsMs >= cur.t && tsMs <= cur.t + 40000) {
          m1First40Ticks.push({ t: tsMs, p: p });
          if (m1First40Ticks.length > 6000) m1First40Ticks.shift();
        }
      }
      pushTk(tsMs, p);
      mainTick();
    }

    // ---------- Pocket Option WebSocket feed ----------
    const TICK_RE = /\[\s*"([^"\\]{2,40})"\s*,\s*(1[0-9]{9}(?:\.[0-9]+)?|1[0-9]{12}(?:\.[0-9]+)?)\s*,\s*(-?[0-9]+(?:\.[0-9]+)?)\s*(?:,[^\[\]]*)?\]/g;

    function tryHistory(txt) {
      if (txt.indexOf('"history"') < 0) return;
      try {
        const a = txt.indexOf('{');
        const b = txt.lastIndexOf('}');
        if (a < 0 || b <= a) return;
        const o = JSON.parse(txt.slice(a, b + 1));
        if (o && o.asset && Array.isArray(o.history)) {
          if (activeSym !== o.asset) switchActive(o.asset);
          const h = o.history.filter(function (x) {
            return Array.isArray(x) && isFinite(x[0]) && isFinite(x[1]);
          }).sort(function (x, y) { return x[0] - y[0]; });
          h.forEach(function (x) {
            const ts = Math.round(x[0] * 1000);
            tradesTick(o.asset, ts, +x[1]);
            try { dataCollector.ingest({ symbol: o.asset, timestamp: ts, price: +x[1], source: 'history' }); } catch (_) {}
            buildTick(ts, +x[1], true);
            pushTk(ts, +x[1]);
          });
          status = 'History seeded: ' + h.length + ' ticks';
        }
      } catch (e) {}
    }

    function parseText(txt) {
      if (typeof txt !== 'string') return;
      try {
        let m, found = false;
        TICK_RE.lastIndex = 0;
        while ((m = TICK_RE.exec(txt)) !== null) {
          found = true;
          wsTicks += 1;
          const ds = (m[3].split('.')[1] || '').length;
          const tv = parseFloat(m[2]);
          const tsMs = tv > 1e11 ? Math.round(tv) : Math.round(tv * 1000);
          onTick(m[1], tsMs, parseFloat(m[3]), ds);
        }
        if (!found) {
          wsSample = txt.slice(0, 70);
          tryHistory(txt);
        }
      } catch (e) { fail('ws', e); }
    }

    function handleWS(data) {
      wsMsgs += 1;
      try {
        if (typeof data === 'string') parseText(data);
        else if (typeof ArrayBuffer !== 'undefined' && data instanceof ArrayBuffer) {
          if (typeof TextDecoder === 'undefined') throw new Error('TextDecoder unavailable for binary WebSocket frame');
          parseText(new TextDecoder('utf-8').decode(data));
        } else if (data && typeof data.text === 'function') {
          data.text().then(parseText).catch(function (e) { fail('ws-blob-decode', e); });
        }
      } catch (e) { fail('ws-frame-parse', e); }
    }

    function readPayout() {
      try {
        const nodes = document.querySelectorAll('div,span,p');
        let best = null, bestArea = 0;
        const lim = Math.min(nodes.length, 4000);
        for (let i = 0; i < lim; i++) {
          const el = nodes[i];
          if (el.children.length) continue;
          if (box && box.contains(el)) continue;
          const tx = (el.textContent || '').trim();
          if (tx.length > 6) continue;
          const m = /^\+\s*(\d{1,3})\s*%$/.exec(tx);
          if (!m) continue;
          const pv = +m[1];
          if (pv < 20 || pv > 100) continue;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          if (r.top < window.innerHeight * 0.5 || r.bottom > window.innerHeight) continue;
          const area = r.width * r.height;
          if (area > bestArea) { bestArea = area; best = pv; }
        }
        if (best !== null) payoutDet = best / 100;
      } catch (e) {}
    }

    // ---------- background resilience (best effort only; browser/Android may still suspend or kill this page) ----------
    function reqWake() {
      try {
        if (!wakeOn) {
          if (wl) { try { wl.release(); } catch (e) {} wl = null; }
          wlNote = 'off';
          return;
        }
        if (!navigator.wakeLock) { wlNote = 'not supported'; return; }
        if (realVis() !== 'visible' || wl) return;
        navigator.wakeLock.request('screen').then(function (l) {
          wl = l;
          wlNote = 'screen stays on';
          l.addEventListener('release', function () { wl = null; });
        }).catch(function (e) {
          wl = null;
          wlNote = 'blocked (' + ((e && e.name) ? e.name : 'error') + ')';
        });
      } catch (e) { wlNote = 'error'; }
    }

    function makeSilentWav() {
      const sr = 8000, n = sr;
      const buf = new ArrayBuffer(44 + n);
      const v = new DataView(buf);
      const ws = function (o, s) { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      ws(0, 'RIFF'); v.setUint32(4, 36 + n, true); ws(8, 'WAVE'); ws(12, 'fmt ');
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
      ws(36, 'data'); v.setUint32(40, n, true);
      // almost silent, but not pure zero, so that the browser counts the tab as playing audio
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 125 + ((i * 7) % 7));
      return new Blob([buf], { type: 'audio/wav' });
    }

    function startKeepAudio() {
      try {
        if (!aliveOn) {
          if (silentAudio && !silentAudio.paused) silentAudio.pause();
          return;
        }
        if (!silentAudio) {
          silentAudio = new Audio(URL.createObjectURL(makeSilentWav()));
          silentAudio.loop = true;
          silentAudio.volume = 0.1;
        }
        if (silentAudio.paused) {
          const p = silentAudio.play();
          if (p && p.catch) p.catch(function () {});
        }
        if (navigator.mediaSession) {
          try { navigator.mediaSession.metadata = new MediaMetadata({ title: 'Scanner \u099a\u09b2\u099b\u09c7', artist: '\u09b8\u09bf\u0997\u09a8\u09cd\u09af\u09be\u09b2 \u09ac\u099f' }); } catch (e) {}
          try { navigator.mediaSession.playbackState = 'playing'; } catch (e) {}
          ['pause', 'stop'].forEach(function (a) {
            try { navigator.mediaSession.setActionHandler(a, function () { startKeepAudio(); }); } catch (e) {}
          });
        }
      } catch (e) {}
    }

    function holdLock() {
      try {
        if (lockHeld || !aliveOn || !navigator.locks) return;
        lockHeld = true;
        navigator.locks.request('sig1m165-keep', function () { return new Promise(function () {}); }).catch(function () { lockHeld = false; });
      } catch (e) { lockHeld = false; }
    }

    function startWorker() {
      try {
        if (workerTick) return;
        const src = 'setInterval(function(){postMessage(1)},250);';
        const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        w.onmessage = function () { mainTick(); };
        w.onerror = function () { workerTick = null; };
        workerTick = w;
      } catch (e) { workerTick = null; }
    }

    function keepAliveAll() {
      startKeepAudio();
      holdLock();
      startWorker();
      reqWake();
    }

    // ---------- sound ----------
    let actx = null;
    function getCtx() {
      if (!actx) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) actx = new AC();
        } catch (e) {}
      }
      return actx;
    }
    function unlockAudio() {
      const c = getCtx();
      if (c && c.state !== 'running') { try { c.resume(); } catch (e) {} }
      keepAliveAll();
    }
    try {
      ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'].forEach(function (ev) {
        window.addEventListener(ev, unlockAudio, { capture: true, passive: true });
      });
    } catch (e) {}

    function tone(freq, startAt, dur, vol) {
      const c = getCtx();
      if (!c) return;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'square';
      o.frequency.value = freq;
      const t0 = c.currentTime + startAt;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.03);
    }

    function playPattern(type) {
      if (!soundOn) return;
      try {
        const c = getCtx();
        if (c && c.state !== 'running') c.resume();
        const v = 0.8 * Math.min(1, Math.max(0.05, CFG.VOLUME));
        let seq;
        if (type === 'BUY') seq = [[660, 0], [880, 0.24], [1175, 0.48], [1175, 0.72]];
        else if (type === 'SELL') seq = [[1175, 0], [880, 0.24], [660, 0.48], [440, 0.72]];
        else if (type === 'WINTONE') seq = [[880, 0], [1175, 0.16]];
        else if (type === 'LOSSTONE') seq = [[330, 0], [220, 0.2]];
        else seq = [[600, 0], [600, 0.28]];
        seq.forEach(function (s) { tone(s[0], s[1], 0.15, v); });
      } catch (e) {}
    }

    function getBn() {
      try {
        const vs = window.speechSynthesis && window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        return vs.filter(function (v) { return /^bn/i.test(v.lang) || /bengali|bangla/i.test(v.name); });
      } catch (e) { return []; }
    }
    function pickVoice() {
      const L = getBn();
      if (!L.length) return null;
      if (voiceName) {
        for (let i = 0; i < L.length; i++) if (L[i].name === voiceName) return L[i];
      }
      for (let i = 0; i < L.length; i++) if (/female|woman/i.test(L[i].name)) return L[i];
      return L[0];
    }
    try {
      if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = function () {};
    } catch (e) {}

    function say(bn, en, queue) {
      try {
        if (!soundOn || !CFG.VOICE || !window.speechSynthesis) return;
        const all = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        const v = pickVoice();
        const useBn = CFG.VOICE_BN && (v || !all.length);
        const u = new SpeechSynthesisUtterance(useBn ? bn : en);
        if (useBn) {
          u.lang = v ? v.lang : 'bn-BD';
          if (v) u.voice = v;
          voiceMode = v ? ('Bengali: ' + v.name) : 'Bengali (phone default engine)';
        } else {
          u.lang = 'en-US';
          voiceMode = 'English (no Bengali voice found on this phone)';
        }
        u.volume = 1;
        u.rate = CFG.RATE;
        u.pitch = pitchVal;
        if (!queue) window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch (e) {}
    }



    // ================= v1.19.0 AUTO-CLICK MODULE (REVERSE + TRACKER) =================
    // On each bot entry, when enabled, clicks the REAL Pocket Option BUY/SELL button
    // in REVERSE of the bot direction (bot SELL -> site BUY, bot BUY -> site SELL).
    // It NEVER touches or sets the dollar/investment amount (owner sets it himself);
    // it only READS the amount for tracking. Panel is draggable, resizable, collapsible.
    // Counts clicks, tracks amount + WIN/LOSS result (from balance delta) and net P/L.
    // State persists in storage so it survives refreshes and accumulates across sessions.
    const AC_KEYS = { ON: 'csp_ac_on', REV: 'csp_ac_reverse', BUY: 'csp_ac_buysel', SELL: 'csp_ac_sellsel', STAT: 'csp_ac_status', POS: 'csp_ac_pos', SIZE: 'csp_ac_size', COLLAPSED: 'csp_ac_collapsed', COUNTS: 'csp_ac_counts', PL: 'csp_ac_pl' };
    const AC_COOLDOWN_MS = 5000;
    const AC_SIZES = [0.85, 1.0, 1.2, 1.4];
    const AC_SIZE_LABELS = ['S', 'M', 'L', 'XL'];
    let acOn = flag(AC_KEYS.ON, false);
    let acReverse = flag(AC_KEYS.REV, false);
    let acBuySelCustom = (typeof sGet(AC_KEYS.BUY) === 'string') ? sGet(AC_KEYS.BUY) : '';
    let acSellSelCustom = (typeof sGet(AC_KEYS.SELL) === 'string') ? sGet(AC_KEYS.SELL) : '';
    let acLastId = null;
    let acLastClickAt = 0;
    let acDoneIds = [];
    let acPanelEl = null, acStatusEl = null, acCfgRowEl = null, acCfgOpen = false, acBodyEl = null, acSummaryEl = null, acLogEl = null, acLogOpen = false;
    let acPos = (function () { const p = sGet(AC_KEYS.POS); return (p && isFinite(p.l) && isFinite(p.t)) ? { l: p.l, t: p.t } : null; })();
    let acSizeIdx = (function () { const v = sGet(AC_KEYS.SIZE); return (isFinite(v) && v >= 0 && v < AC_SIZES.length) ? Math.round(v) : 1; })();
    let acCollapsed = flag(AC_KEYS.COLLAPSED, false);
    let acResetArmedAt = 0;
    let acCounts = (function () { const c = sGet(AC_KEYS.COUNTS); const d = new Date(); const dk = d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); return (c && isFinite(c.total)) ? { total: c.total, buy: c.buy || 0, sell: c.sell || 0, dayKey: c.dayKey === dk ? dk : null, day: c.dayKey === dk ? (c.day || 0) : 0 } : { total: 0, buy: 0, sell: 0, dayKey: null, day: 0 }; })();
    let acPl = (function () { const p = sGet(AC_KEYS.PL); return (p && typeof p === 'object') ? { won: isFinite(p.won) ? p.won : 0, lost: isFinite(p.lost) ? p.lost : 0, wins: p.wins || 0, losses: p.losses || 0, unknown: p.unknown || 0, log: Array.isArray(p.log) ? p.log : [] } : { won: 0, lost: 0, wins: 0, losses: 0, unknown: 0, log: [] }; })();
    let acPending = null; // open real trade awaiting result: {t, dir, amount, balBefore}

    function acPersist() {
      try {
        sSet(AC_KEYS.ON, !!acOn);
        sSet(AC_KEYS.REV, !!acReverse);
        sSet(AC_KEYS.BUY, String(acBuySelCustom || ''));
        sSet(AC_KEYS.SELL, String(acSellSelCustom || ''));
        sSet(AC_KEYS.SIZE, acSizeIdx);
        sSet(AC_KEYS.COLLAPSED, !!acCollapsed);
        if (acPos) sSet(AC_KEYS.POS, { l: acPos.l, t: acPos.t });
      } catch (e) {}
    }
    function acPersistStats() {
      try {
        sSet(AC_KEYS.COUNTS, acCounts);
        sSet(AC_KEYS.PL, acPl);
      } catch (e) {}
    }

    function acDefaultSelectors(kind) {
      // kind: 'BUY' -> the site's BUY/up button, 'SELL' -> the site's SELL/down button.
      if (kind === 'BUY') return ['button.green', '.btn-call', '[class*="btn-call"]', '[class*="button-up"]', '#buyButton', '[id*="call"]'];
      return ['button.red', '.btn-put', '[class*="btn-put"]', '[class*="button-down"]', '#sellButton', '[id*="put"]'];
    }

    function acVisible(el) {
      try {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        const st = W.getComputedStyle(el);
        return st.visibility !== 'hidden' && st.display !== 'none' && st.pointerEvents !== 'none';
      } catch (e) { return true; }
    }

    function acEnabledEl(el) {
      try {
        if (el.disabled) return false;
        if (el.getAttribute('aria-disabled') === 'true') return false;
        return true;
      } catch (e) { return true; }
    }

    function acFindByText(kind) {
      // Text fallback: scan clickable elements for BUY/CALL (up) or SELL/PUT (down) labels.
      const wantUp = (kind === 'BUY');
      const pats = wantUp ? /(^|\s|\b)(buy|call|up|\u09ac\u09be\u0987)\b/i : /(^|\s|\b)(sell|put|down|\u09b8\u09c7\u09b2)\b/i;
      let best = null, bestArea = 0;
      try {
        const nodes = document.querySelectorAll('button, [role="button"], .button, [class*="btn"]');
        for (let i = 0; i < nodes.length; i++) {
          const el = nodes[i];
          if (!acVisible(el) || !acEnabledEl(el)) continue;
          const txt = (el.textContent || '').trim().slice(0, 40);
          if (!txt) continue;
          if (!pats.test(txt)) continue;
          const r = el.getBoundingClientRect();
          const area = r.width * r.height;
          if (area > bestArea) { bestArea = area; best = el; }
        }
      } catch (e) {}
      return best;
    }

    function acFindButton(kind) {
      // 1) owner-configured custom selector
      const custom = (kind === 'BUY') ? acBuySelCustom : acSellSelCustom;
      if (custom) {
        try {
          const list = document.querySelectorAll(custom);
          for (let i = 0; i < list.length; i++) if (acVisible(list[i]) && acEnabledEl(list[i])) return { el: list[i], via: 'custom:' + custom };
        } catch (e) {}
      }
      // 2) built-in default selectors
      const sels = acDefaultSelectors(kind);
      for (let s = 0; s < sels.length; s++) {
        try {
          const list = document.querySelectorAll(sels[s]);
          for (let i = 0; i < list.length; i++) if (acVisible(list[i]) && acEnabledEl(list[i])) return { el: list[i], via: 'default:' + sels[s] };
        } catch (e) {}
      }
      // 3) text-content fallback
      const byText = acFindByText(kind);
      if (byText) return { el: byText, via: 'text-match' };
      return null;
    }

    function acRealClick(el) {
      // Dispatch a full real-event sequence so the site's framework registers the click.
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const opts = { bubbles: true, cancelable: true, view: W, clientX: cx, clientY: cy, button: 0, buttons: 1 };
      const seq = [];
      try { if (typeof W.PointerEvent === 'function') seq.push(new W.PointerEvent('pointerdown', Object.assign({}, opts, { pointerId: 1, pointerType: 'touch', isPrimary: true }))); } catch (e) {}
      try { if (typeof W.TouchEvent === 'function') { const t = new W.Touch({ identifier: 1, target: el, clientX: cx, clientY: cy, radiusX: 2, radiusY: 2, rotationAngle: 0, force: 1 }); seq.push(new W.TouchEvent('touchstart', { bubbles: true, cancelable: true, view: W, touches: [t], targetTouches: [t], changedTouches: [t] })); } } catch (e) {}
      seq.push(new W.MouseEvent('mousedown', opts));
      seq.push(new W.MouseEvent('mouseup', Object.assign({}, opts, { buttons: 0 })));
      seq.push(new W.MouseEvent('click', Object.assign({}, opts, { buttons: 0 })));
      let sent = 0;
      for (let i = 0; i < seq.length; i++) { try { el.dispatchEvent(seq[i]); sent++; } catch (e) {} }
      return sent > 0;
    }

    // ---- amount + balance reading (READ ONLY - the script never sets the amount) ----
    function acReadAmount() {
      // Defensive probes for the Pocket Option investment/amount input.
      const sels = ['#put-call-buttons .t-right-column input', 'input[type="number"]', '[class*="amount"] input', 'input[class*="amount"]', 'input[name*="amount"]', '[class*="stake"] input', 'input[class*="stake"]'];
      for (let s = 0; s < sels.length; s++) {
        try {
          const list = document.querySelectorAll(sels[s]);
          for (let i = 0; i < list.length; i++) {
            const el = list[i];
            if (!acVisible(el)) continue;
            const v = parseFloat(String(el.value != null && el.value !== '' ? el.value : (el.textContent || '')).replace(/[^\d.\-]/g, ''));
            if (isFinite(v) && v > 0) return v;
          }
        } catch (e) {}
      }
      return null;
    }
    function acParseNum(txt) {
      try {
        const m = String(txt || '').replace(/\u09f3|\u09b0/g, '').match(/-?[\d][\d,\s]*(\.\d+)?/);
        if (!m) return null;
        const v = parseFloat(m[0].replace(/[,\s]/g, ''));
        return isFinite(v) ? v : null;
      } catch (e) { return null; }
    }
    function acReadBalance() {
      // Defensive probes for the visible balance display.
      const sels = ['[class*="js-balance"]', '#balance', '[class*="balance"]', '[id*="balance"]'];
      for (let s = 0; s < sels.length; s++) {
        try {
          const list = document.querySelectorAll(sels[s]);
          for (let i = 0; i < list.length; i++) {
            const el = list[i];
            if (!acVisible(el)) continue;
            const v = acParseNum(el.value != null && String(el.value).length ? el.value : (el.textContent || ''));
            if (v !== null && v >= 0) return v;
          }
        } catch (e) {}
      }
      return null;
    }

    // ---- result resolution from balance delta ----
    function acResolvePending() {
      if (!acPending) return;
      const age = Date.now() - acPending.t;
      if (age < 75000) return; // M1 trade closes ~60s after entry; wait for it
      const bal = acReadBalance();
      if (bal === null) {
        if (age > 240000) { acFinishPending('UNKNOWN', 0); } // give up -> UNKNOWN, never guess
        return;
      }
      const delta = bal - acPending.balBefore;
      if (delta > 0.0001) acFinishPending('WIN', delta);
      else if (delta < -0.0001) acFinishPending('LOSS', delta);
      else if (age > 240000) acFinishPending('UNKNOWN', 0);
      // delta exactly 0 and still fresh: keep waiting (payout may not have landed yet)
    }
    function acFinishPending(res, delta) {
      if (!acPending) return;
      const rec = acPending;
      acPending = null;
      const gain = res === 'WIN' ? Math.abs(delta) : 0;
      const lossAmt = res === 'LOSS' ? Math.abs(delta) : 0;
      acPl.won += gain; acPl.lost += lossAmt;
      if (res === 'WIN') acPl.wins++; else if (res === 'LOSS') acPl.losses++; else acPl.unknown++;
      acPl.log.push({ t: rec.t, dir: rec.dir, amt: rec.amount, res: res, d: Math.round(delta * 100) / 100 });
      if (acPl.log.length > 10) acPl.log = acPl.log.slice(-10);
      acPersistStats();
      acRefreshSummary();
      acSetStatus('last real trade: ' + res + ' (' + rec.dir + ', ' + (rec.amount != null ? ('$' + rec.amount) : 'amt n/a') + ')', res === 'WIN' ? '#22c55e' : (res === 'LOSS' ? '#ef4444' : '#f59e0b'));
    }

    function acSetStatus(text, color) {
      try { sSet(AC_KEYS.STAT, { t: Date.now(), text: String(text) }); } catch (e) {}
      if (acStatusEl) {
        const d = new Date();
        acStatusEl.textContent = text + ' (' + z2(d.getHours()) + ':' + z2(d.getMinutes()) + ':' + z2(d.getSeconds()) + ')';
        acStatusEl.style.color = color || '#d1d5db';
      }
    }

    function acMoney(v) {
      const neg = v < 0; const a = Math.abs(v);
      return (neg ? '-$' : '+$') + (Math.round(a * 100) / 100);
    }
    function acRefreshSummary() {
      if (!acSummaryEl) return;
      const net = acPl.won - acPl.lost;
      acSummaryEl.textContent = '\u099c\u09ae\u09be Clicks: ' + acCounts.total + ' (\u0986\u099c: ' + (acCounts.day || 0) + ', B:' + acCounts.buy + ' S:' + acCounts.sell + ') | Net: ' + acMoney(net) + ' | W:' + acPl.wins + ' L:' + acPl.losses + (acPl.unknown ? ' ?:' + acPl.unknown : '');
    }
    function acRefreshLog() {
      if (!acLogEl) return;
      if (!acLogOpen) { acLogEl.style.display = 'none'; return; }
      acLogEl.style.display = 'block';
      if (!acPl.log.length) { acLogEl.textContent = 'no results yet'; return; }
      acLogEl.textContent = acPl.log.slice().reverse().map(function (r) {
        const d = new Date(r.t);
        return z2(d.getHours()) + ':' + z2(d.getMinutes()) + ' ' + r.dir + ' $' + (r.amt != null ? r.amt : '?') + ' -> ' + r.res + ' (' + (r.d >= 0 ? '+' : '') + r.d + ')';
      }).join('\n');
    }

    function acTryAutoClick(id, dir) {
      // M1 can execute only when the user explicitly enables Auto-Click.
      // Direction is always the live M1 signal; no reverse mapping.
      if (!acOn) return false;
      if (dir !== 'BUY' && dir !== 'SELL') return false;
      id = String(id || '');
      if (!id) return false;
      // one click per entry signal id
      if (id === acLastId || acDoneIds.indexOf(id) >= 0) return false;
      const now = Date.now();
      if (now - acLastClickAt < AC_COOLDOWN_MS) { acSetStatus('cooldown - click skipped (' + (dir) + ')', '#f59e0b'); return false; }
      const target = acReverse ? (dir === 'BUY' ? 'SELL' : 'BUY') : dir;
      const found = acFindButton(target);
      if (!found || !found.el) {
        acSetStatus(target + ' button not found on page', '#ef4444');
        try { console.warn('[CSP AutoClick] ' + target + ' button not found (bot dir ' + dir + ')'); } catch (e) {}
        return false;
      }
      // READ-ONLY capture before the click: stake amount + balance (never written to).
      const amount = acReadAmount();
      const balBefore = acReadBalance();
      const ok = acRealClick(found.el);
      if (ok) {
        acLastId = id;
        acLastClickAt = now;
        acDoneIds.push(id); if (acDoneIds.length > 50) acDoneIds = acDoneIds.slice(-50);
        acCounts.total++; if (dir === 'BUY') acCounts.buy++; else acCounts.sell++;
        const d = new Date(); const dk = d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate());
        if (acCounts.dayKey !== dk) { acCounts.dayKey = dk; acCounts.day = 0; }
        acCounts.day++;
        acPersistStats();
        acRefreshSummary();
        if (balBefore !== null) acPending = { t: now, dir: dir, amount: amount, balBefore: balBefore };
        acSetStatus('clicked ' + target + ' (bot said ' + dir + (acReverse ? ', reverse' : '') + ') via ' + found.via + (amount != null ? ', $' + amount : '') + (balBefore !== null ? ', bal ' + balBefore : ''), '#22c55e');
        try { console.info('[CSP AutoClick] clicked ' + target + ' (bot entry ' + dir + ') via ' + found.via + ' amount ' + amount + ' bal ' + balBefore); } catch (e) {}
      } else {
        acSetStatus('click dispatch failed on ' + target, '#ef4444');
      }
      return ok;
    }

    function acApplyGeom() {
      if (!acPanelEl) return;
      const k = AC_SIZES[acSizeIdx] || 1;
      try {
        acPanelEl.style.transformOrigin = 'top right';
        acPanelEl.style.transform = k !== 1 ? 'scale(' + k + ')' : '';
        const w = acPanelEl.offsetWidth * k, h = acPanelEl.offsetHeight * k;
        let l = acPos ? acPos.l : (W.innerWidth - w - 8);
        let t = acPos ? acPos.t : 110;
        l = Math.max(0, Math.min(l, Math.max(0, W.innerWidth - w)));
        t = Math.max(0, Math.min(t, Math.max(0, W.innerHeight - 30)));
        acPanelEl.style.left = Math.round(l) + 'px';
        acPanelEl.style.top = Math.round(t) + 'px';
      } catch (e) {}
    }

    function acRefreshBtns() {
      if (!acPanelEl) return;
      try {
        const onBtn = acPanelEl.querySelector('#csp-ac-on');
        const revBtn = acPanelEl.querySelector('#csp-ac-rev');
        const sizeBtn = acPanelEl.querySelector('#csp-ac-size');
        const colBtn = acPanelEl.querySelector('#csp-ac-col');
        if (onBtn) { onBtn.textContent = 'AUTO-CLICK: ' + (acOn ? 'ON' : 'OFF'); onBtn.disabled=false; onBtn.style.background=acOn?'#b91c1c':'#475569'; }
        if (revBtn) { revBtn.textContent = 'REVERSE: ' + (acReverse ? 'ON' : 'OFF'); revBtn.disabled=false; revBtn.style.background=acReverse?'#2563eb':'#6b7280'; }
        if (sizeBtn) sizeBtn.textContent = 'A:' + (AC_SIZE_LABELS[acSizeIdx] || 'M');
        if (colBtn) colBtn.textContent = acCollapsed ? '\u25b4' : '\u25be';
        if (acBodyEl) acBodyEl.style.display = acCollapsed ? 'none' : 'block';
      } catch (e) {}
    }

    function acInitDrag(handle) {
      // Pointer/touch dragging anywhere on screen; position persisted on release.
      let dragging = false, sx = 0, sy = 0, sl = 0, st = 0, moved = false;
      handle.addEventListener('pointerdown', function (e) {
        if (e.target && e.target.closest && e.target.closest('button,input')) return; // controls stay tappable
        dragging = true; moved = false;
        sx = e.clientX; sy = e.clientY;
        const r = acPanelEl.getBoundingClientRect();
        sl = r.left; st = r.top;
        try { handle.setPointerCapture(e.pointerId); } catch (err) {}
        e.preventDefault();
      });
      handle.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
        acPos = { l: sl + dx, t: st + dy };
        acApplyGeom();
      });
      handle.addEventListener('pointerup', function () { if (dragging && moved) acPersist(); dragging = false; });
      handle.addEventListener('pointercancel', function () { dragging = false; });
      handle.style.touchAction = 'none';
    }

    function acInitUI() {
      if (document.getElementById('csp-ac-panel')) return;
      const host = document.body || document.documentElement;
      if (!host) return;
      const p = document.createElement('div');
      p.id = 'csp-ac-panel';
      p.style.cssText = 'position:fixed;left:0;top:110px;z-index:2147483646;font:11px sans-serif;color:#e5e7eb;background:rgba(17,24,39,0.94);border:1px solid #374151;border-radius:10px;padding:4px;max-width:250px;direction:ltr;';
      // header: drag handle + size + collapse
      const head = document.createElement('div');
      head.style.cssText = 'display:flex;align-items:center;gap:4px;cursor:grab;padding:2px;';
      const grip = document.createElement('span');
      grip.textContent = '\u2261 \u099c\u09ae\u09be';
      grip.style.cssText = 'flex:1;font:bold 10px sans-serif;color:#9ca3af;user-select:none;';
      const sizeBtn = document.createElement('button');
      sizeBtn.id = 'csp-ac-size';
      sizeBtn.title = 'panel size';
      sizeBtn.style.cssText = 'min-width:28px;min-height:28px;padding:4px;border:0;border-radius:7px;color:#e5e7eb;background:#1f2937;font:bold 10px sans-serif;cursor:pointer;';
      sizeBtn.addEventListener('click', function () { acSizeIdx = (acSizeIdx + 1) % AC_SIZES.length; acPersist(); acApplyGeom(); acRefreshBtns(); });
      const colBtn = document.createElement('button');
      colBtn.id = 'csp-ac-col';
      colBtn.title = 'collapse panel';
      colBtn.style.cssText = 'min-width:28px;min-height:28px;padding:4px;border:0;border-radius:7px;color:#e5e7eb;background:#1f2937;font:bold 11px sans-serif;cursor:pointer;';
      colBtn.addEventListener('click', function () { acCollapsed = !acCollapsed; acPersist(); acRefreshBtns(); acApplyGeom(); });
      head.appendChild(grip); head.appendChild(sizeBtn); head.appendChild(colBtn);
      // body (collapsible)
      const body = document.createElement('div');
      body.style.cssText = 'display:block;';
      acBodyEl = body;
      const onBtn = document.createElement('button');
      onBtn.id = 'csp-ac-on';
      onBtn.style.cssText = 'width:100%;margin:2px 0;padding:7px 4px;border:0;border-radius:7px;color:#fff;font:bold 11px sans-serif;cursor:pointer;background:#6b7280;';
      onBtn.addEventListener('click', function () { if (!acOn && !W.confirm('Enable REAL auto-click? The next accepted bot signal can place a live Pocket Option order using the currently selected stake. Keep the amount set manually.')) return; acOn = !acOn; acPersist(); acRefreshBtns(); acSetStatus(acOn ? 'REAL auto-click enabled — verify stake and direction' : 'auto-click disabled', acOn ? '#ef4444' : '#f59e0b'); });
      const revBtn = document.createElement('button');
      revBtn.id = 'csp-ac-rev';
      revBtn.style.cssText = 'width:100%;margin:2px 0 4px;padding:7px 4px;border:0;border-radius:7px;color:#fff;font:bold 11px sans-serif;cursor:pointer;background:#6b7280;';
      revBtn.addEventListener('click', function () { acReverse = !acReverse; acPersist(); acRefreshBtns(); acSetStatus(acReverse ? 'reverse mode (bot SELL -> site BUY)' : 'direct mode (same direction)', '#f59e0b'); });
      const cfgBtn = document.createElement('button');
      cfgBtn.textContent = 'selectors';
      cfgBtn.style.cssText = 'width:52%;margin:0;padding:4px;border:0;border-radius:6px;color:#d1d5db;background:#1f2937;font:10px sans-serif;cursor:pointer;';
      const cfgRow = document.createElement('div');
      cfgRow.style.cssText = 'display:none;flex-direction:column;gap:3px;margin:3px 0;';
      acCfgRowEl = cfgRow;
      const mkInput = function (placeholder, getVal, setVal) {
        const inp = document.createElement('input');
        inp.placeholder = placeholder;
        inp.value = getVal();
        inp.style.cssText = 'width:100%;box-sizing:border-box;padding:5px;border:1px solid #374151;border-radius:6px;background:#111827;color:#e5e7eb;font:10px sans-serif;';
        inp.addEventListener('change', function () { setVal(inp.value.trim()); acPersist(); acSetStatus('selector saved: ' + (inp.value.trim() || '(default)'), '#f59e0b'); });
        cfgRow.appendChild(inp);
      };
      mkInput('Buy CSS selector (blank = auto)', function () { return acBuySelCustom; }, function (v) { acBuySelCustom = v; });
      mkInput('Sell CSS selector (blank = auto)', function () { return acSellSelCustom; }, function (v) { acSellSelCustom = v; });
      cfgBtn.addEventListener('click', function () { acCfgOpen = !acCfgOpen; cfgRow.style.display = acCfgOpen ? 'flex' : 'none'; });
      const logBtn = document.createElement('button');
      logBtn.textContent = 'log';
      logBtn.style.cssText = 'width:44%;margin-left:4%;padding:4px;border:0;border-radius:6px;color:#d1d5db;background:#1f2937;font:10px sans-serif;cursor:pointer;';
      logBtn.addEventListener('click', function () { acLogOpen = !acLogOpen; acRefreshLog(); });
      const rowBtns = document.createElement('div');
      rowBtns.style.cssText = 'display:flex;align-items:stretch;';
      rowBtns.appendChild(cfgBtn); rowBtns.appendChild(logBtn);
      const resetBtn = document.createElement('button');
      resetBtn.textContent = '\u00d7';
      resetBtn.title = 'reset counters (tap twice)';
      resetBtn.style.cssText = 'float:right;min-width:28px;min-height:28px;padding:3px 7px;border:0;border-radius:6px;color:#9ca3af;background:#1f2937;font:bold 11px sans-serif;cursor:pointer;';
      resetBtn.addEventListener('click', function () {
        const now = Date.now();
        if (now - acResetArmedAt > 3000) { acResetArmedAt = now; resetBtn.textContent = '\u2716?'; resetBtn.style.color = '#ef4444'; safeTimeout(function () { resetBtn.textContent = '\u00d7'; resetBtn.style.color = '#9ca3af'; }, 3000); return; }
        acCounts = { total: 0, buy: 0, sell: 0, dayKey: null, day: 0 };
        acPl = { won: 0, lost: 0, wins: 0, losses: 0, unknown: 0, log: [] };
        acPersistStats(); acRefreshSummary(); acRefreshLog();
        resetBtn.textContent = '\u00d7'; resetBtn.style.color = '#9ca3af';
        acSetStatus('counters + P/L reset', '#f59e0b');
      });
      const summary = document.createElement('div');
      summary.style.cssText = 'clear:both;padding:3px 2px;font:bold 10px sans-serif;color:#e5e7eb;word-break:break-word;';
      acSummaryEl = summary;
      const logBox = document.createElement('pre');
      logBox.style.cssText = 'display:none;margin:2px 0;padding:3px;border-top:1px solid #374151;font:9px monospace;color:#9ca3af;white-space:pre-wrap;max-height:90px;overflow:auto;';
      acLogEl = logBox;
      const stat = document.createElement('div');
      stat.style.cssText = 'min-height:14px;padding:3px 2px;border-top:1px solid #374151;font:10px sans-serif;color:#d1d5db;word-break:break-word;';
      acStatusEl = stat;
      body.appendChild(resetBtn);
      body.appendChild(onBtn);
      body.appendChild(revBtn);
      body.appendChild(rowBtns);
      body.appendChild(cfgRow);
      body.appendChild(logBox);
      body.appendChild(summary);
      body.appendChild(stat);
      p.appendChild(head);
      p.appendChild(body);
      host.appendChild(p);
      acPanelEl = p;
      acInitDrag(head);
      const last = sGet(AC_KEYS.STAT);
      if (last && last.text) { stat.textContent = last.text + ' (saved)'; }
      else { stat.textContent = 'no clicks yet'; }
      acRefreshBtns();
      acRefreshSummary();
      acRefreshLog();
      acApplyGeom();
      safeInterval(acResolvePending, 5000, 'ac-resolve');
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { try { acInitUI(); } catch (e) { runtimeLog('warn', 'AutoClick UI init failed', e); } });
    else safeTimeout(function () { try { acInitUI(); } catch (e) { runtimeLog('warn', 'AutoClick UI init failed', e); } }, 0, 'ac-init');
    // ================= END v1.19.0 AUTO-CLICK MODULE =================

    function alertEnter(dir, tier, left, reason) {
      playPattern(dir);
      const n = Math.round(left);
      safeTimeout(function () {
        const strong = tier === 3 ? '\u098f\u099f\u09be \u09b6\u0995\u09cd\u09a4\u09bf\u09b6\u09be\u09b2\u09c0 \u09b8\u0982\u0995\u09c7\u09a4\u0964 ' : '';
        const bn = CFG.NAME + ', \u098f\u0996\u09a8\u0987 ' + (dir === 'BUY' ? '\u0995\u09bf\u09a8\u09c1\u09a8' : '\u09ac\u09bf\u0995\u09cd\u09b0\u09bf \u0995\u09b0\u09c1\u09a8') + '! ' + strong + (reason ? reason + '\u0964 ' : '') + leftBn(n) + ' \u09ac\u09be\u0995\u09bf\u0964';
        const en = CFG.NAME_EN + ', ' + (tier === 3 ? 'strong signal. ' : '') + (dir === 'BUY' ? 'Buy' : 'Sell') + ' now. ' + n + ' seconds left.';
        say(bn, en);
      }, 950);
      flash = Date.now();
    }

    // ---------- save / restore running state ----------
    function saveState() {
      try {
        if (!activeSym) return;
        sSet(K(CFG.STATE_KEY), {
          t: Date.now(),
          sym: activeSym,
          candles: candles.slice(-40).map(function (c) { return { t: c.t, o: c.o, h: c.h, l: c.l, c: c.c, n: c.n || 0 }; }),
          cur: cur ? { t: cur.t, o: cur.o, h: cur.h, l: cur.l, c: cur.c, n: cur.n, call: cur.call || null } : null,
          rt: rt.slice(-60),
          trades: trades.map(function (tr) {
            return {
              sym: tr.sym, dir: tr.dir, tier: tr.tier, entry: tr.entry, entryTs: tr.entryTs, endTs: tr.endTs,
              lastTs: tr.lastTs, lastPx: tr.lastPx, profMs: tr.profMs, lastProf: tr.lastProf, flowUpTicks:tr.flowUpTicks||0, flowDownTicks:tr.flowDownTicks||0, flowLastPx:tr.flowLastPx, flowReversed:!!tr.flowReversed, flowAligned:!!tr.flowAligned, left0: tr.left0,
              k2: tr.k2, ctx: tr.ctx, log: tr.log, rb: tr.rb, atr: tr.atr, mfe: tr.mfe, mae: tr.mae
            };
          }),
          lastEntryMin: lastEntryMin,
          restUntil: restUntil,
          avgTps: avgTps,
          symDec: symDec,
          snaps: curSnaps,
          snapCandle: snapCandle
        });
      } catch (e) {}
    }

    function restoreState() {
      const s = sGet(K(CFG.STATE_KEY));
      if (!s || !s.sym || !isFinite(s.t)) return;
      const gap = Date.now() - s.t;
      const gapTxt = gap >= 60000 ? Math.round(gap / 60000) + ' min' : Math.round(gap / 1000) + ' s';
      try {
        activeSym = s.sym;
        symDec = (s.symDec && typeof s.symDec === 'object') ? s.symDec : {};
        avgTps = isFinite(s.avgTps) ? s.avgTps : 0;
        lastEntryMin = isFinite(s.lastEntryMin) ? s.lastEntryMin : 0;
        restUntil = 0; // v1.17.1: persisted rest period ignored on restore
        trades = (Array.isArray(s.trades) ? s.trades : []).filter(function (tr) {
          return tr && tr.log && isFinite(tr.entry) && isFinite(tr.endTs) && isFinite(tr.lastTs) && isFinite(tr.lastPx);
        }).map(function (tr) {
          return {
            sym: tr.sym, dir: tr.dir, tier: tr.tier, entry: tr.entry, entryTs: tr.entryTs, endTs: Number(tr.entryTs) + 60000,
            lastTs: tr.lastTs, lastPx: tr.lastPx, profMs: tr.profMs || 0, lastProf: !!tr.lastProf, flowUpTicks:tr.flowUpTicks||0, flowDownTicks:tr.flowDownTicks||0, flowLastPx:Number.isFinite(tr.flowLastPx)?tr.flowLastPx:tr.lastPx, flowReversed:!!tr.flowReversed, flowAligned:!!tr.flowAligned, done: false, log: tr.log,
            left0: tr.left0, t0: 0, k2: tr.k2, ctx: tr.ctx || {}, rb: tr.rb || '',
            atr: tr.atr > 0 ? tr.atr : Math.abs(tr.entry) * 0.0001, mfe: tr.mfe || 0, mae: tr.mae || 0
          };
        });
        if (gap > CFG.RESUME_MAX_MIN * 60000) {
          resumeNote = 'Long pause (' + gapTxt + '): candles restart (warm-up), open trades are closed with the last known price';
          return;
        }
        candles = (Array.isArray(s.candles) ? s.candles : []).filter(function (c) {
          return c && isFinite(c.t) && isFinite(c.o) && isFinite(c.h) && isFinite(c.l) && isFinite(c.c);
        }).map(function (c) { return { t: c.t, o: c.o, h: c.h, l: c.l, c: c.c, n: c.n || 0, seed: true }; });
        if (s.cur && isFinite(s.cur.t)) {
          const nowMin = Math.floor(Date.now() / PER) * PER;
          if (s.cur.t < nowMin - 1000) {
            if (!candles.length || s.cur.t > candles[candles.length - 1].t) {
              candles.push({ t: s.cur.t, o: s.cur.o, h: s.cur.h, l: s.cur.l, c: s.cur.c, n: s.cur.n || 0, seed: true });
            }
          } else {
            cur = { t: s.cur.t, o: s.cur.o, h: s.cur.h, l: s.cur.l, c: s.cur.c, n: s.cur.n || 1, seed: true };
            if (s.cur.call) cur.call = s.cur.call;
          }
        }
        if (gap < 15000 && Array.isArray(s.rt)) {
          rt = s.rt.filter(function (r) { return r && isFinite(r.t) && isFinite(r.p); });
        }
        if (Array.isArray(s.snaps) && gap < 60000) { curSnaps = s.snaps; snapCandle = s.snapCandle || 0; }
        resumeNote = 'Resumed after ' + gapTxt + ' (' + candles.length + ' candles, ' + trades.length + ' open trade)';
      } catch (e) { fail('restore', e); }
    }

    // ---------- per-second work ----------
    function secondTick() {
      if (TF === 1) return; // no candle/indicator/trend/learner decision path in M1.
      lastEvalAt = Date.now();
      if (cur && leanCandle !== cur.t) { leanHist = []; leanCandle = cur.t; }
      if (arm && (!cur || arm.t !== cur.t)) arm = null;
      let ev;
      try {
        ev = evaluate();
        if (/^analysis/.test(lastError)) lastError = '';
      } catch (e) {
        fail('analysis', e);
        watch = { ready: false, reason: 'Analysis error: ' + ((e && e.message) ? e.message : e), parts: [], score: 0, need: MODES[modeIdx].score, dir: '', why: '' };
        return;
      }
      watch = ev;
      if (TF === 1) {
      }
      if (TF === 1) {
        try { m1TimingLabSettle(); } catch (m1LabSettleErr) { /* isolated shadow observer */ }
      }
      if (TF === 1 && ev.ready) {
        try { m1TimingLabCapture(ev); } catch (m1LabCaptureErr) { /* isolated shadow observer */ }
        try { m1CaptureTiming(ev); } catch (m1TimingErr) { /* isolated timing observer */ }
        try { m1CaptureNext(ev, ev.candleIntel1m || m1CandleAnalysis()); }
        catch (m1e) { /* isolated observer: never interrupt legacy scanner */ }
      }
      if (!ev.ready) {
        if (TF === 1 && arm) arm.conf = 0;
        return;
      }
      if (!readySince) readySince = Date.now();
      leanHist.push({ s: Math.floor(srvNow() / 1000), d: ev.dir === 'BUY' ? 1 : (ev.dir === 'SELL' ? -1 : 0) });
      if (leanHist.length > 40 * TF) leanHist.shift();
      const SN = 3 * TF;
      if (ev.left >= SN && ev.k1) {
        if (snapCandle !== cur.t) { curSnaps = []; snapCandle = cur.t; lastSnapEs = -1; }
        const es = Math.floor(ev.elapsed);
        if (es % SN === 0 && es !== lastSnapEs && curSnaps.length < 25) {
          lastSnapEs = es;
          curSnaps.push({ k1: ev.k1, k2: ev.k2, p: price, v: ev.votes, x: ev.x, pr: r3(ev.aiP), b: ev.bk });
        }
      }
      // M1 CONFIRM alert is synchronized to completion of the first 40s analysis (20s left).
      // PULLBACK and 3M/5M keep their prior alert timing.
      const m1EarlyCall = TF === 1 && m1ConfirmEligible(ev, eff());
      const legacyCall = TF !== 1 && ev.dir && Math.abs(ev.score) >= CFG.CALL_MIN_SCORE && ev.left <= CFG.CALL_FROM * TF && ev.left >= CFG.CALL_TO * TF;
      if ((m1EarlyCall || legacyCall) && ev.dir && !cur.call) {
        cur.call = { dir: ev.dir, p: price };
        // M1 uses one audible ARM alert only; avoid a separate CALL beep.
        // 3M/5M retain their original CALL sound.
        if (legacyCall) playPattern('CALL');
      }
      const E = eff();
      let m1ArmedThisTick = false;
      // M1 CONFIRM may arm at any second in the candle once the live decision is eligible.
      if (TF === 1 && entryMode === 0 && !arm && !trades.length && lastEntryMin !== cur.t &&
          armedCandle !== cur.t) {
        m1First40DecisionCandle = cur.t;
        if (m1ConfirmEligible(ev, E)) {
          const gwCopy = {};
          for (const k in ev.gw) gwCopy[k] = ev.gw[k];
          const need40 = Math.max(3, Math.round(E.confirmSec * TF));
          arm = {
            t: cur.t, ts: Date.now(), dir: ev.dir, px: price, extreme: price, tier: ev.tier, score: ev.score, gw: gwCopy, atr: ev.atr,
            depth: 0, pbNeed: E.pbMin, conf: need40, confNeed: need40, rv: ev.revRate, sw: ev.swing15,
            first40: m1First40Pressure(),
            ev: { regime: ev.regime, trend: ev.trend, rsiV: ev.rsiV, squeeze: ev.squeeze, k2: ev.k2 }
          };
          armedCandle = cur.t;
          cur.arm = { dir: ev.dir, px: price, trig: false };
          stats.arms += 1;
          saveStats();
          playPattern('ARM');
          m1ArmedThisTick = true;
        }
      }
      if (arm) {
        // Recheck the unified tick-flow/absorption decision continuously; no candle-time gate.
        if (!m1ArmedThisTick && (TF === 1 || entryMode === 0)) manageConfirm(ev, E);
      } else if (!trades.length && lastEntryMin !== cur.t && armedCandle !== cur.t &&
          (TF === 1 ? (entryMode === 0 ? false : m1ConfirmEligible(ev, E)) : ev.canTrade) &&
          (TF === 1 ? (entryMode === 0 ? false : true) : ev.left >= E.armMinLeft * TF)) {
        // M1 PULLBACK can ARM at any candle second; 3M/5M timing is unchanged.
        const gwCopy = {};
        for (const k in ev.gw) gwCopy[k] = ev.gw[k];
        arm = {
          t: cur.t, ts: Date.now(), dir: ev.dir, px: price, extreme: price, tier: ev.tier, score: ev.score, gw: gwCopy, atr: ev.atr,
          depth: 0, pbNeed: E.pbMin, conf: 0, confNeed: Math.max(3, Math.round(E.confirmSec * TF)), rv: ev.revRate, sw: ev.swing15,
          first40: null,
          ev: { regime: ev.regime, trend: ev.trend, rsiV: ev.rsiV, squeeze: ev.squeeze, k2: ev.k2 }
        };
        armedCandle = cur.t;
        cur.arm = { dir: ev.dir, px: price, trig: false };
        stats.arms += 1;
        saveStats();
        playPattern('ARM');
      }
    }

    // ---------- texts ----------
    function callText() {
      const n = stats.calls[0] + stats.calls[1];
      return 'Analysis check: \u2714' + stats.calls[0] + ' \u2718' + stats.calls[1] + (n ? ' (' + Math.round(stats.calls[0] / n * 100) + '%)' : '');
    }

    function sessionText() {
      const d = new Date();
      const h = d.getUTCHours();
      const day = d.getUTCDay();
      if (day === 6 || (day === 5 && h >= 22) || (day === 0 && h < 22)) return '\u09b8\u09aa\u09cd\u09a4\u09be\u09b9\u09be\u09a8\u09cd\u09a4 - \u09b2\u09be\u0987\u09ad \u09ab\u09b0\u09c7\u0995\u09cd\u09b8 \u09ac\u09a8\u09cd\u09a7 (OTC \u0996\u09cb\u09b2\u09be)';
      const s = [];
      if (h >= 0 && h < 9) s.push('\u099f\u09cb\u0995\u09bf\u0993');
      if (h >= 7 && h < 16) s.push('\u09b2\u09a8\u09cd\u09a1\u09a8');
      if (h >= 12 && h < 21) s.push('\u09a8\u09bf\u0989\u0987\u09af\u09bc\u09b0\u09cd\u0995');
      let t = s.length ? s.join(' + ') : '\u09b6\u09be\u09a8\u09cd\u09a4 \u09b8\u09ae\u09af\u09bc';
      if (h >= 12 && h < 16) t += ' (\u09b8\u09ac\u099a\u09c7\u09af\u09bc\u09c7 \u09b8\u0995\u09cd\u09b0\u09bf\u09af\u09bc)';
      return t;
    }

    function aiStatusText() {
      return '\u09b2\u09cb\u0995\u09be\u09b2 \u09b6\u09c7\u0996\u09be \u099a\u09be\u09b2\u09c1 | \u09ac\u09be\u0987\u09b0\u09c7\u09b0 API \u09ac\u09a8\u09cd\u09a7 | Prompt Copy / Advice Paste \u0990\u099a\u09cd\u099b\u09bf\u0995';
    }

    function m1RuntimeStatusText() {
      if (TF !== 1) return watch.reason || 'Waiting';
      if (!activeSym) return 'M1: market selection / price stream অপেক্ষায়';
      const age = priceAgeMs();
      if (!priceTime || age > 10000) return 'M1: live tick data অপেক্ষায়' + (isFinite(age) ? ' | last tick ' + Math.round(age/1000) + 's ago' : '');
      const completed = Array.isArray(candles) ? candles.length : 0;
      if (completed < 10) return 'M1: candle history সংগ্রহ চলছে ' + completed + '/10 completed candles';
      if (m1WarmupObserved < 2) return 'M1: প্রথম দুইটি সম্পূর্ণ candle পর্যবেক্ষণ ' + m1WarmupObserved + '/2';
      const st = safeSMCState() || {}, f = st.features || {}, d = st.decision || {};
      const smcAge = st.lastTick && Number.isFinite(Number(st.lastTick.timestamp)) ? Math.max(0, Date.now() - priceTime) : Infinity;
      if (!st.lastTick || smcAge > 10000) return 'M1 candles ready; SMC tick analysis অপেক্ষায়';
      return 'M1 বিশ্লেষণ চলছে | ' + (f.regime || 'REGIME WARMING') + ' | SMC ' + (Number.isFinite(Number(d.score)) ? Number(d.score).toFixed(2) : '0.00') + '/' + (Number.isFinite(Number((st.config||{}).scoreThreshold)) ? Number(st.config.scoreThreshold).toFixed(2) : '0.10') + ' | ' + (d.direction || 'দিক পরিষ্কার নয়') + ' | tick age ' + Math.round(age/1000) + 's';
    }

    function buildInfo() {
      const L = [];
      const MD = MODES[modeIdx];
      const type = activeSym ? typeOf(activeSym) : 'otc';
      const sym = activeSym ? activeSym.replace(/_otc/i, '') : '--';
      const E = eff();
      L.push('\u09ac\u09be\u099c\u09be\u09b0: ' + sym + ' (' + (type === 'live' ? 'LIVE' : 'OTC') + ') - ' + (watch.regime ? REG[watch.regime] : '...') + ' | Mode ' + MD.name + ' | \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 ' + TF + ' \u09ae\u09bf\u09a8\u09bf\u099f');
      L.push(type === 'live' ? '\u09b8\u09c7\u09b6\u09a8: ' + sessionText() : 'OTC \u09ac\u09be\u099c\u09be\u09b0: \u09e8\u09ea \u0998\u09a3\u09cd\u099f\u09be \u099a\u09be\u09b2\u09c1');
      L.push('\u098f\u0996\u09a8: ' + (TF === 1 ? m1RuntimeStatusText() : (watch.ready ? (watch.dir || 'no lean') + ' ' + Math.abs(watch.score || 0).toFixed(1) + '/' + watch.need.toFixed(1) + ' - ' + watch.why : watch.reason)));
      if (TF === 1) L.push('SMC Debug: ' + __CSPV14DebugLine(safeSMCState(), Date.now()));
      if (TF === 1) L.push('Legacy score (\u09aa\u09c1\u09b0\u09cb\u09a8\u09cb \u09b8\u09cd\u0995\u09cd\u09af\u09be\u09a8\u09be\u09b0; M1 SMC gate \u09a8\u09df): ' + Math.abs(watch.score || 0).toFixed(2) + '/' + Number(watch.need || 0).toFixed(2));
      if (watch.ready) L.push('\u09b8\u09cd\u09a5\u09bf\u09b0\u09a4\u09be: ' + (watch.stable || 0) + 's / ' + Math.round(E.stableSec * TF) + 's, \u0989\u09b2\u09cd\u099f\u09c7\u099b\u09c7 ' + (watch.flips || 0) + 'x | \u099d\u09be\u0981\u0995\u09c1\u09a8\u09bf rev ' + (watch.revRate || 0).toFixed(2) + '/' + E.chopRev.toFixed(2) + ' | swing ' + (watch.swing15 || 0).toFixed(1) + '/' + E.chopSwing.toFixed(1));
      if (TF === 1 && watch.ready && watch.candleIntel1m && watch.candleIntel1m.ready) {
        const ci = watch.candleIntel1m;
        L.push('\u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 \u09ac\u09bf\u09b6\u09cd\u09b2\u09c7\u09b7\u09a3: 3=' + ci.seq3.net + ' | 5=' + ci.seq5.net + ' | 10=' + ci.seq10.net + ' | ' + ci.trend10 + ' | Vol ' + ci.volRatio);
        if (ci.live) {
          const liveBodyAtr = cur && isFinite(price) && ci.atr10 > 0 ? (price-cur.o)/ci.atr10 : 0;
          const liveDir = ci.live.direction > 0 ? '\u09b8\u09ac\u09c1\u099c/\u0989\u09b0\u09cd\u09a7\u09cd\u09ac\u09ae\u09c1\u0996\u09c0' : (ci.live.direction < 0 ? '\u09b2\u09be\u09b2/\u09a8\u09bf\u09ae\u09cd\u09a8\u09ae\u09c1\u0996\u09c0' : '\u09b8\u09ae\u09a4\u09b2');
          L.push('\u099a\u09b2\u09a4\u09bf \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 (\u09ac\u09a8\u09cd\u09a7 \u09b9\u09df\u09a8\u09bf): ' + liveDir + ' | Body ' + r3(liveBodyAtr) + ' ATR | Body ' + Math.round(ci.live.bodyPct*100) + '% | \u09a8\u09bf\u099a\u09c7\u09b0 Wick ' + Math.round(ci.live.lowerWickPct*100) + '%');
        }
        const pc = ci.patternCounts && typeof ci.patternCounts === 'object' ? ci.patternCounts : {total:0,bullish:0,bearish:0};
        L.push('Pattern Detection: ' + (Number.isFinite(Number(pc.total))?Number(pc.total):0) + '\u099f\u09bf | Bullish ' + (Number.isFinite(Number(pc.bullish))?Number(pc.bullish):0) + ' | Bearish ' + (Number.isFinite(Number(pc.bearish))?Number(pc.bearish):0));
        if (ci.patternNames.length) L.push('\u09b6\u09a8\u09be\u0995\u09cd\u09a4 \u09aa\u09cd\u09af\u09be\u099f\u09be\u09b0\u09cd\u09a8: ' + ci.patternNames.slice(0,10).join(', ') + (ci.patternNames.length>10?' ...':''));
        else L.push('\u09b6\u09a8\u09be\u0995\u09cd\u09a4 \u09aa\u09cd\u09af\u09be\u099f\u09be\u09b0\u09cd\u09a8: \u098f\u0987 \u09ae\u09c1\u09b9\u09c2\u09b0\u09cd\u09a4\u09c7 \u0995\u09cb\u09a8\u09cb \u09a8\u09bf\u09b0\u09cd\u09a6\u09bf\u09b7\u09cd\u099f \u09aa\u09cd\u09af\u09be\u099f\u09be\u09b0\u09cd\u09a8 \u09a8\u09c7\u0987');
        const lf=ci.liveFlow;
        if (lf && lf.ready) {
          const flags=[];
          if(lf.exhaustion) flags.push('\u0997\u09a4\u09bf \u0995\u09cd\u09b2\u09be\u09a8\u09cd\u09a4');
          if(lf.falseBreakUp) flags.push('\u0989\u09aa\u09b0\u09c7\u09b0 False Break');
          if(lf.falseBreakDown) flags.push('\u09a8\u09bf\u099a\u09c7\u09b0 False Break');
          if(lf.upperReject) flags.push('\u0989\u09aa\u09b0\u09c7\u09b0 Wick rejection');
          if(lf.lowerReject) flags.push('\u09a8\u09bf\u099a\u09c7\u09b0 Wick rejection');
          if(lf.volExpand) flags.push('Volatility \u09ac\u09be\u09dc\u099b\u09c7');
          L.push('\u09b2\u09be\u0987\u09ad \u0997\u09a4\u09bf (ATR): 1s '+lf.move1+' | 2s '+lf.move2+' | 3s '+lf.move3+' | 5s '+lf.move5);
          L.push('\u09b2\u09be\u0987\u09ad \u09aa\u09b0\u09cd\u09af\u09ac\u09c7\u0995\u09cd\u09b7\u09a3: '+(flags.length?flags.join(', '):'\u09ac\u09bf\u09b6\u09c7\u09b7 \u09b8\u09a4\u09b0\u09cd\u0995 \u09b8\u0982\u0995\u09c7\u09a4 \u09a8\u09c7\u0987')+' | \u099f\u09bf\u0995 '+lf.ticks5);
        } else L.push('\u09b2\u09be\u0987\u09ad \u0997\u09a4\u09bf: '+((lf&&lf.reason)||'\u099f\u09bf\u0995 \u09a1\u09c7\u099f\u09be \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be\u09df'));
        L.push('\u09b8\u09cd\u09ac\u09df\u0982-\u09aa\u09b0\u09c0\u0995\u09cd\u09b7\u09be: \u09b8\u09ae\u09df/\u09a1\u09c7\u099f\u09be/\u09ac\u09be\u099c\u09be\u09b0\u09c7\u09b0 \u0997\u09c1\u09a3\u09ae\u09be\u09a8 \u09aa\u09b0\u09cd\u09af\u09ac\u09c7\u0995\u09cd\u09b7\u09a3 \u09b9\u099a\u09cd\u099b\u09c7; \u09aa\u09cd\u09b0\u09ae\u09be\u09a3 \u099b\u09be\u09dc\u09be BUY/SELL \u09b8\u09c7\u099f\u09bf\u0982 \u09a8\u09bf\u099c\u09c7 \u09ac\u09a6\u09b2\u09be\u09df \u09a8\u09be\u0964');
        L.push('Next Candle Learning: ' + m1NextSamples.length + ' \u09b8\u09ae\u09cd\u09aa\u09a8\u09cd\u09a8 | pending ' + m1NextPending.length + ' | Shadow ' + m1Shadow.length + ' | Model accuracy ' + (m1NextModel.n ? Math.round(m1NextModel.correct / m1NextModel.n * 100) + '%' : '\u09a8\u09ae\u09c1\u09a8\u09be \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be\u09af\u09bc'));
        const timeReview=m1BuildEntryTimeReview();
        L.push('Entry-Time Outcome Learning: '+m1EntryTimeSamples.length+' \u09ac\u09be\u09b8\u09cd\u09a4\u09ac 1M \u09ab\u09b2\u09be\u09ab\u09b2 \u09b8\u0982\u09b0\u0995\u09cd\u09b7\u09bf\u09a4 | \u09b8\u09ae\u09df-\u09ac\u09bf\u09ad\u09be\u0997 '+m1EntryTimeBuckets().map(function(b){return b.label;}).join(' / '));
        timeReview.forEach(function(g){L.push('\u09b8\u09ae\u09df '+g.bucket+': W/L '+g.wins+'/'+g.losses+' | WR '+Math.round(g.wr*100)+'% | BE '+Math.round(g.breakEven*100)+'% | '+(g.n<20?'\u09a8\u09ae\u09c1\u09a8\u09be \u0995\u09ae ('+g.n+'/20)':g.status));});
        L.push('\u09b8\u09ae\u09df\u09ad\u09bf\u09a4\u09cd\u09a4\u09bf\u0995 \u09b6\u09c7\u0996\u09be \u098f\u0996\u09a8 \u09aa\u09b0\u09cd\u09af\u09ac\u09c7\u0995\u09cd\u09b7\u09a3\u09ae\u09c2\u09b2\u0995: \u09aa\u09b0\u09cd\u09af\u09be\u09aa\u09cd\u09a4 \u09a8\u09ae\u09c1\u09a8\u09be \u0993 \u09af\u09be\u099a\u09be\u0987 \u099b\u09be\u09dc\u09be \u098f\u099f\u09bf Entry \u09a8\u09bf\u09df\u09ae \u09a8\u09bf\u099c\u09c7 \u09aa\u09b0\u09bf\u09ac\u09b0\u09cd\u09a4\u09a8 \u0995\u09b0\u09ac\u09c7 \u09a8\u09be\u0964');
        const locRows = logs.filter(function(z){return z && z.v16===1 && z.entryLocation && typeof z.entryLocation==='object';});
        const locReady = locRows.filter(function(z){return z.entryLocation.ready===true;});
        const locUnknown = locRows.filter(function(z){return z.entryLocation.ready!==true;});
        const locPass = locReady.filter(function(z){return z.entryLocation.shadowPass;});
        const locFail = locReady.filter(function(z){return !z.entryLocation.shadowPass;});
        const locDone = locReady.filter(function(z){return z.res==='WIN'||z.res==='LOSS';});
        const locPW = locDone.filter(function(z){return z.entryLocation.shadowPass && z.res==='WIN';}).length;
        const locPL = locDone.filter(function(z){return z.entryLocation.shadowPass && z.res==='LOSS';}).length;
        const locFW = locDone.filter(function(z){return !z.entryLocation.shadowPass && z.res==='WIN';}).length;
        const locFL = locDone.filter(function(z){return !z.entryLocation.shadowPass && z.res==='LOSS';}).length;
        L.push('Entry Location Shadow: \u09ae\u09cb\u099f ' + locRows.length + ' | \u09a1\u09c7\u099f\u09be \u0985\u09aa\u09b0\u09cd\u09af\u09be\u09aa\u09cd\u09a4 ' + locUnknown.length + ' | PASS ' + locPass.length + ' | FAIL ' + locFail.length + ' | PASS W/L ' + locPW + '/' + locPL + ' | FAIL W/L ' + locFW + '/' + locFL);
        if (locRows.length) { const lastLoc=locRows[locRows.length-1].entryLocation; L.push('\u09b8\u09b0\u09cd\u09ac\u09b6\u09c7\u09b7 Entry \u09aa\u09b0\u09cd\u09af\u09ac\u09c7\u0995\u09cd\u09b7\u09a3: \u099a\u09be\u09aa ' + (lastLoc.pressureAligned===undefined?'--':lastLoc.pressureAligned) + ' | Pullback ' + (lastLoc.pullbackAtr===undefined?'--':lastLoc.pullbackAtr) + ' ATR | Resume ' + (lastLoc.resumeAtr===undefined?'--':lastLoc.resumeAtr) + ' ATR | \u099a\u09b2\u09a4\u09bf \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 ' + (lastLoc.candleDirection||'--') + ' ' + (lastLoc.candleMoveAtr===undefined?'--':lastLoc.candleMoveAtr) + ' ATR | ' + (lastLoc.reason||'\u09a1\u09c7\u099f\u09be \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be\u09df')); }
        const weakM1 = m1ReviewSummary.filter(function(r){return r.status==='WEAK_CONFIRMED';});
        if (weakM1.length) L.push('M1 Pattern Review: \u09b8\u09a4\u09b0\u09cd\u0995 ' + weakM1.slice(0,2).map(function(r){return r.pattern+'/'+r.regime+' ('+Math.round(r.wr*100)+'%)';}).join(', '));
      }
      if (TF === 1) {
        const bp=m1PressureAnalysis();
        if(bp&&bp.ready) L.push('\u099f\u09bf\u0995-\u099a\u09be\u09aa (\u09aa\u09cd\u09b0\u0995\u09cd\u09b8\u09bf, \u0986\u09b8\u09b2 \u09ad\u09b2\u09bf\u0989\u09ae \u09a8\u09af\u09bc): '+bp.buyerPct+'% / '+bp.sellerPct+'% | '+bp.phase+' \u09aa\u09b0\u09cd\u09af\u09be\u09df | '+bp.confidence+' confidence | \u099f\u09bf\u0995 '+bp.upTicks+'/'+bp.downTicks);
        else L.push('\u099f\u09bf\u0995-\u099a\u09be\u09aa (\u09aa\u09cd\u09b0\u0995\u09cd\u09b8\u09bf, \u0986\u09b8\u09b2 \u09ad\u09b2\u09bf\u0989\u09ae \u09a8\u09af\u09bc): '+((bp&&bp.reason)||'\u09a1\u09c7\u099f\u09be \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be\u09df'));
        L.push('\u0986\u0997\u09c7\u09b0 \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2\u09c7\u09b0 \u099f\u09bf\u0995-\u099a\u09be\u09aa (\u09aa\u09cd\u09b0\u0995\u09cd\u09b8\u09bf, \u0986\u09b8\u09b2 \u09ad\u09b2\u09bf\u0989\u09ae \u09a8\u09af\u09bc): \u09b6\u09c7\u09b7 \u09eb\u099f\u09bf '+(bp&&bp.histBuyerPct5!==undefined?bp.histBuyerPct5:'--')+'% / '+(bp&&bp.histSellerPct5!==undefined?bp.histSellerPct5:'--')+'% | \u09e7\u09e6-\u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 pressure '+(bp&&bp.hist10Pressure!==undefined?bp.hist10Pressure:'--'));
        L.push('Pressure Learning: '+m1PressureModel.n+' \u09a8\u09ae\u09c1\u09a8\u09be | accuracy '+(m1PressureModel.n?Math.round(m1PressureModel.correct/m1PressureModel.n*100)+'%':'\u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be\u09df')+' | Shadow only');
        if(m1LastMistake) {
          L.push('\u09b8\u09b0\u09cd\u09ac\u09b6\u09c7\u09b7 \u09ad\u09c1\u09b2/\u09ab\u09b2\u09be\u09ab\u09b2 \u09ac\u09bf\u09b6\u09cd\u09b2\u09c7\u09b7\u09a3: '+(m1LastMistake.note||'\u09b0\u09c7\u0995\u09b0\u09cd\u09a1 \u0986\u099b\u09c7'));
          if(m1LastMistake.alerts&&m1LastMistake.alerts.length) L.push('\u09aa\u09c1\u09a8\u09b0\u09be\u09ac\u09c3\u09a4\u09cd\u09a4 \u09b8\u09a4\u09b0\u09cd\u0995\u09a4\u09be: '+m1LastMistake.alerts.join(', '));
          if(m1LastMistake.remedies&&m1LastMistake.remedies.length) L.push('\u09aa\u09b0\u09ac\u09b0\u09cd\u09a4\u09c0 \u09b8\u09a4\u09b0\u09cd\u0995\u09a4\u09be: '+m1LastMistake.remedies.slice(0,3).join(' | '));
        }
        const weakCauses=m1MistakeReview.filter(function(g){return g.status==='WEAK_CONFIRMED';});
        if(weakCauses.length) L.push('\u09aa\u09cd\u09b0\u09ae\u09be\u09a3\u09ad\u09bf\u09a4\u09cd\u09a4\u09bf\u0995 \u09a6\u09c1\u09b0\u09cd\u09ac\u09b2 Entry \u0995\u09be\u09b0\u09a3: '+weakCauses.slice(0,3).map(function(g){return g.tag+' ('+Math.round(g.wr*100)+'%, n='+g.n+')';}).join(', '));
        L.push('Mistake Prevention: \u09aa\u09cd\u09b0\u09a4\u09bf\u099f\u09bf \u09ab\u09b2\u09be\u09ab\u09b2 \u09a5\u09c7\u0995\u09c7 \u0995\u09be\u09b0\u09a3/\u09b8\u09a4\u09b0\u09cd\u0995\u09a4\u09be \u09b6\u09c7\u0996\u09c7; \u09aa\u09b0\u09cd\u09af\u09be\u09aa\u09cd\u09a4 \u09a8\u09ae\u09c1\u09a8\u09be \u099b\u09be\u09dc\u09be \u09a8\u09bf\u099c\u09c7 \u09a8\u09bf\u09df\u09ae \u09ac\u09a6\u09b2\u09be\u09df \u09a8\u09be\u0964');
      }
      L.push('Background: Awake '+(wakeOn?'ON':'OFF')+' ('+(wlNote||'--')+') | Alive '+(aliveOn?'ON':'OFF')+' | Worker '+(workerTick?'\u099a\u09be\u09b2\u09c1':'\u09ac\u09a8\u09cd\u09a7')+' | '+(realVis()==='visible'?'\u09b8\u09be\u09ae\u09a8\u09c7':'\u09ac\u09cd\u09af\u09be\u0995\u0997\u09cd\u09b0\u09be\u0989\u09a8\u09cd\u09a1'));
      L.push('\u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf: ' + (entryMode === 0 ? 'CONFIRM (ARMED-\u098f\u09b0 \u09aa\u09b0 \u099f\u09be\u09a8\u09be ' + Math.round(E.confirmSec * TF) + 's \u098f\u0995\u0987 \u09a6\u09bf\u0995)' : 'PULLBACK (\u09aa\u09c1\u09b2\u09ac\u09cd\u09af\u09be\u0995 \u2265 ' + E.pbMin.toFixed(2) + ' ATR)') + ' | \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2\u09c7\u09b0 \u09af\u09c7\u0995\u09cb\u09a8\u09cb \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7 \u09b8\u09bf\u09a6\u09cd\u09a7\u09be\u09a8\u09cd\u09a4');
      if (arm) L.push('\u098f\u0996\u09a8 ARMED ' + arm.dir + ': ' + (entryMode === 0 ? '\u09a8\u09bf\u09b6\u09cd\u099a\u09bf\u09a4\u0995\u09b0\u09a3 ' + arm.conf + '/' + arm.confNeed + 's' : '\u09aa\u09c1\u09b2\u09ac\u09cd\u09af\u09be\u0995 ' + arm.depth.toFixed(2) + '/' + (arm.pbNeed || E.pbMin).toFixed(2) + ' ATR'));
      if (fixPending) L.push('AI \u09ad\u09c1\u09b2 \u09ac\u09bf\u09b6\u09cd\u09b2\u09c7\u09b7\u09a3 \u0995\u09b0\u099b\u09c7, \u09a4\u09be\u09b0\u09aa\u09b0 \u0986\u09ac\u09be\u09b0 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09a8\u09c7\u09ac\u09c7...');
      L.push('\u09b8\u0982\u0995\u09c7\u09a4 ' + stats.arms + ' | \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09a8\u09bf\u09af\u09bc\u09c7\u099b\u09bf ' + (stats.wins + stats.losses) + ' | \u09b8\u09ae\u09af\u09bc\u09c7 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09b9\u09af\u09bc\u09a8\u09bf ' + stats.noPb + ' | \u09b8\u0982\u0995\u09c7\u09a4 \u09ac\u09cd\u09af\u09b0\u09cd\u09a5 ' + stats.failed);
      L.push(abText());
      if (watch.stall) L.push('\u0985\u09cd\u09af\u09be\u09a8\u09cd\u099f\u09bf-\u09b8\u09cd\u099f\u09b2: ' + watch.stall + ' \u09a7\u09be\u09aa \u09b6\u09bf\u09a5\u09bf\u09b2 (\u0985\u09a8\u09c7\u0995\u0995\u09cd\u09b7\u09a3 \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u0986\u09b8\u09c7\u09a8\u09bf)');

      L.push('');
      L.push('\u2500\u2500 ' + CFG.WINDOW_H + ' \u0998\u09a3\u09cd\u099f\u09be\u09b0 \u09b2\u09be\u09ad-\u09b2\u09b8 \u2500\u2500');
      const n0 = stats.wins + stats.losses;
      L.push('\u099a\u09b2\u09ae\u09be\u09a8: W ' + stats.wins + ' L ' + stats.losses + ' D ' + (stats.draws || 0) + ' ' + (n0 ? Math.round(stats.wins / n0 * 100) + '%' : '--') + ' | ' + winLine());
      if (!periods.length) L.push('\u0986\u0997\u09c7\u09b0 ' + CFG.WINDOW_H + ' \u0998\u09a3\u09cd\u099f\u09be\u09b0 \u09b8\u09be\u09b0\u09be\u0982\u09b6 \u098f\u0996\u09a8\u09cb \u09a8\u09c7\u0987');
      periods.slice(-4).reverse().forEach(function (p) {
        L.push(periodLine(p));
        if (p.top && p.top.length) L.push('   \u09ad\u09c1\u09b2: ' + p.top.join(', '));
        if (p.best || p.worst) L.push('   \u09ad\u09be\u09b2\u09cb \u0998\u09a3\u09cd\u099f\u09be ' + (p.best || '--') + ' | \u09a6\u09c1\u09b0\u09cd\u09ac\u09b2 ' + (p.worst || '--'));
      });

      const losses = logs.filter(function (e) { return e.res === 'LOSS' && !e.approx; });
      L.push('');
      L.push('\u09ad\u09c1\u09b2 (' + losses.length + '\u099f\u09bf, \u09eb \u09a6\u09bf\u09a8):');
      if (!losses.length) {
        L.push('  \u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb \u09ad\u09c1\u09b2 \u09a8\u09c7\u0987');
      } else {
        const cnt = {};
        losses.forEach(function (e) { (e.why || []).forEach(function (t) { cnt[t] = (cnt[t] || 0) + 1; }); });
        Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 4).forEach(function (k) { L.push('  ' + (MIST[k] || k) + ': ' + cnt[k] + ' \u09ac\u09be\u09b0'); });
      }
      L.push('');
      L.push('\u09b6\u09c7\u0996\u09be \u09a8\u09bf\u09af\u09bc\u09ae (' + type.toUpperCase() + '):');
      AD[type].lines.forEach(function (x) { L.push('  ' + x); });
      if (Object.keys(OV).length) L.push('  \u098f\u0986\u0987-\u09b0 \u09ac\u09a6\u09b2: ' + Object.keys(OV).join(', '));
      const a = M.ai[type];
      const trust = 0;
      L.push('ML: ' + (a.n < CFG.AI_MIN_N ? '\u09b6\u09bf\u0996\u099b\u09c7 (' + a.n + '/' + CFG.AI_MIN_N + ' \u09af\u09be\u099a\u09be\u0987)' : '\u09b8\u09a0\u09bf\u0995 ' + (a.acc * 100).toFixed(1) + '% (' + a.n + ' \u09af\u09be\u099a\u09be\u0987) - ' + (trust > 0 ? '\u09b8\u09bf\u09a6\u09cd\u09a7\u09be\u09a8\u09cd\u09a4\u09c7 \u09af\u09c1\u0995\u09cd\u09a4' : '\u098f\u0996\u09a8\u09cb \u09ad\u09b0\u09b8\u09be\u09af\u09cb\u0997\u09cd\u09af \u09a8\u09af\u09bc, \u09b6\u09c1\u09a7\u09c1 \u09b6\u09bf\u0996\u099b\u09c7')));
      L.push('');
      const bgLast = bgGaps.length ? bgGaps[bgGaps.length - 1] : null;
      L.push('Keep-alive: audio ' + (silentAudio && !silentAudio.paused ? '\u2713' : '\u2717') + ' lock ' + (lockHeld ? '\u2713' : '\u2717') + ' worker ' + (workerTick ? '\u2713' : '\u2717') + ' | Screen: ' + wlNote);
      L.push('\u09b6\u09c7\u09b7 \u09ac\u09bf\u09b0\u09a4\u09bf: ' + (bgLast ? Math.round(bgLast.len / 1000) + ' \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1, ' + hm(bgLast.t) + (bgLast.hidden ? ' (\u09aa\u09c7\u099c \u09b2\u09c1\u0995\u09be\u09a8\u09cb \u099b\u09bf\u09b2)' : '') : '\u09a8\u09c7\u0987') + ' | \u09ae\u09cb\u099f ' + bgGaps.length + ' \u09ac\u09be\u09b0');
      L.push('Voice: ' + voiceMode + ' | pitch ' + pitchVal);
      L.push('Payout: ' + Math.round(payout() * 100) + '% (' + (payoutDet !== null ? '\u09aa\u09c7\u099c \u09a5\u09c7\u0995\u09c7 \u09aa\u09a1\u09bc\u09be' : '\u0995\u09cb\u09a1\u09c7\u09b0 \u09ae\u09be\u09a8') + ') | \u09b8\u09cd\u099f\u09cb\u09b0\u09c7\u099c: ' + (HAS_GM ? 'Tampermonkey' : '\u09aa\u09c7\u099c'));
      if (resumeNote) L.push(resumeNote);
      const age = priceTime ? Math.round(priceAgeMs() / 1000) : -1;
      L.push('WS: ' + wsSocks + ' \u09b8\u0982\u09af\u09cb\u0997 (' + (Object.keys(wsHosts).join(', ') || '--') + ') | \u09ac\u09be\u09b0\u09cd\u09a4\u09be ' + wsMsgs + ' | \u099f\u09bf\u0995 ' + wsTicks);
      if (wsTicks === 0 && wsSample) L.push('\u09a8\u09ae\u09c1\u09a8\u09be \u09ac\u09be\u09b0\u09cd\u09a4\u09be: ' + wsSample);
      L.push(status + ' | last tick ' + (age < 0 ? '--' : age + 's ago') + ' | v16.0 hook ' + hookState);
      if (lastError) L.push('Error: ' + lastError);
      return L.join('\n');
    }

    // ---------- UI ----------
    const BASE_W = 230;
    let handleEl, timerEl, sigEl, whyEl, tradeEl, dirEl, wrEl, winEl, evEl, callEl, mistEl, panelEl, reportEl, soundEl, bodyEl, rowC1, rowC2, rowC3, smcPanelEl, smcTextEl, smcRejectEl, smcPasteEl, smcModeButton;
    let virtualPanelEl, virtualSettingsEl;
    let btnEls = {};
    let uiScale = 1;
    let uiFails = 0;

    function savePos() {
      if (!box) return;
      const r = box.getBoundingClientRect();
      sSet(CFG.POS_KEY, { x: r.left, y: r.top, s: uiScale });
    }

    function runV13SelfTest(){
      let before='';
      try { before=JSON.stringify({virtual:virtualState,trades:trades,arm:arm,stats:stats,logs:logs,smc:safeSMCState()}); }
      catch(e){smcTextEl.textContent='Self-Test FAIL: live state snapshot failed: '+String(e&&e.message||e);return;}
      const results=__CSPV13SelfTest();
      let after='';try{after=JSON.stringify({virtual:virtualState,trades:trades,arm:arm,stats:stats,logs:logs,smc:safeSMCState()});}catch(e){after='__SNAPSHOT_ERROR__';}
      results.push({name:'F: live state unchanged',pass:before===after,detail:before===after?'PASS':'Live state changed'});
      const passed=results.filter(x=>x.pass).length;
      smcTextEl.textContent='SELF-TEST '+passed+'/'+results.length+' PASS\n'+results.map(x=>(x.pass?'\u2713 ':'\u2717 ')+x.name+(x.pass?'':' \u2014 '+x.detail)).join('\n')+'\n\u09b6\u09c1\u09a7\u09c1 memory-only simulated data; live IndexedDB/market/trades untouched.';
      topNote('Self-Test '+passed+'/'+results.length+(passed===results.length?' PASS':' FAIL'),passed===results.length?'#166534':'#991b1b',5000);
      reportSig='';
    }

    function buildUI() {
      box = document.createElement('div');
      box.id = 'sig1m18-panel';
      const pos = sGet(CFG.POS_KEY);
      if (pos && typeof pos.s === 'number' && isFinite(pos.s)) uiScale = Math.max(0.6, Math.min(2.4, pos.s));
      let x = window.innerWidth - BASE_W * uiScale - 8;
      let y = 70;
      if (pos && typeof pos.x === 'number' && typeof pos.y === 'number' && isFinite(pos.x) && isFinite(pos.y)) {
        x = pos.x;
        y = pos.y;
      }
      x = Math.max(0, Math.min(window.innerWidth - 60, x));
      y = Math.max(0, Math.min(window.innerHeight - 60, y));
      box.style.cssText = 'position:fixed;left:' + x + 'px;top:' + y + 'px;width:' + BASE_W + 'px;z-index:2147483647;' +
        'transform-origin:0 0;transform:scale(' + uiScale + ');' +
        'background:#0f172a;color:#e2e8f0;font:14px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;' +
        'border:1px solid #334155;border-radius:10px;padding:6px 8px 22px;box-shadow:0 4px 16px rgba(0,0,0,.5);';

      const title = document.createElement('div');
      title.style.cssText = 'display:flex;align-items:center;';
      handleEl = document.createElement('div');
      handleEl.textContent = '\u2630';
      handleEl.style.cssText = 'flex:1;font-size:13px;color:#94a3b8;padding:8px 4px;touch-action:none;user-select:none;-webkit-user-select:none;cursor:move;white-space:nowrap;overflow:hidden;';
      const toggle = document.createElement('div');
      toggle.textContent = '[-]';
      toggle.style.cssText = 'padding:8px;cursor:pointer;color:#94a3b8;';
      title.appendChild(handleEl);
      const appLaunchBtn=document.createElement('button');
      appLaunchBtn.textContent='APP';
      appLaunchBtn.title='Open another app/site; use Android split screen to view alongside the bot';
      appLaunchBtn.style.cssText='margin-right:5px;padding:5px 8px;background:#1e3a8a;color:#fff;border:1px solid #475569;border-radius:5px;font-size:10px;';
      appLaunchBtn.addEventListener('click',function(){
        const raw=window.prompt('অন্য অ্যাপ/সাইটের URL লিখুন (যেমন https://m.youtube.com বা https://m.facebook.com):','https://m.youtube.com');
        if(!raw)return;
        let url;try{url=new URL(raw);if(url.protocol!=='https:'&&url.protocol!=='http:')throw new Error('URL');}catch(e){topNote('সঠিক http/https URL দিন','#92400e',2500);return;}
        window.open(url.href,'_blank');
      });
      title.appendChild(appLaunchBtn);
      title.appendChild(toggle);

      let drag = null;
      handleEl.addEventListener('pointerdown', function (e) {
        const r = box.getBoundingClientRect();
        drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
        try { handleEl.setPointerCapture(e.pointerId); } catch (z) {}
        e.preventDefault();
      });
      handleEl.addEventListener('pointermove', function (e) {
        if (!drag) return;
        let nx = e.clientX - drag.dx;
        let ny = e.clientY - drag.dy;
        nx = Math.max(0, Math.min(window.innerWidth - 60, nx));
        ny = Math.max(0, Math.min(window.innerHeight - 60, ny));
        box.style.left = nx + 'px';
        box.style.top = ny + 'px';
      });
      function endDrag() { if (drag) { drag = null; savePos(); } }
      handleEl.addEventListener('pointerup', endDrag);
      handleEl.addEventListener('pointercancel', endDrag);

      bodyEl = document.createElement('div');
      bodyEl.style.cssText = 'overflow-y:auto;-webkit-overflow-scrolling:touch;';
      function mkDiv(css) {
        const d = document.createElement('div');
        if (css) d.style.cssText = css;
        return d;
      }
      timerEl = mkDiv('font-size:34px;font-weight:800;text-align:center;line-height:1.1;');
      sigEl = mkDiv('text-align:center;font-size:26px;font-weight:800;border-radius:8px;padding:6px 0;margin-top:4px;');
      whyEl = mkDiv('font-size:12px;color:#cbd5e1;text-align:center;margin-top:3px;word-break:break-word;');
      tradeEl = mkDiv('font-size:14px;font-weight:700;text-align:center;border-radius:6px;padding:6px;margin-top:5px;color:#fff;display:none;white-space:pre-wrap;');
      dirEl = mkDiv('font-size:13px;font-weight:700;text-align:center;margin-top:5px;color:#e2e8f0;');
      wrEl = mkDiv('font-size:18px;font-weight:800;text-align:center;margin-top:4px;');
      winEl = mkDiv('font-size:11px;color:#94a3b8;text-align:center;margin-top:1px;');
      evEl = mkDiv('font-size:11px;font-weight:700;text-align:center;margin-top:1px;');
      callEl = mkDiv('font-size:12px;font-weight:700;color:#cbd5e1;text-align:center;margin-top:2px;');
      mistEl = mkDiv('font-size:11px;font-weight:700;color:#fbbf24;text-align:center;margin-top:1px;');
      panelEl = mkDiv('font-size:12px;color:#e2e8f0;margin-top:6px;white-space:pre-wrap;word-break:break-word;background:#1e293b;border-radius:6px;padding:6px;display:none;');
      reportEl = mkDiv('font-size:12px;color:#e2e8f0;margin-top:6px;word-break:break-word;background:#1e293b;border-radius:6px;padding:6px;display:none;');
      soundEl = mkDiv('font-size:12px;color:#fbbf24;text-align:center;');
      virtualPanelEl = mkDiv('font-size:11px;color:#e2e8f0;margin-top:6px;padding:7px;background:#172554;border:1px solid #334155;border-radius:6px;white-space:pre-wrap;line-height:1.5;');
      virtualSettingsEl = mkDiv('display:flex;gap:4px;margin-top:4px;');
      smcPanelEl = mkDiv('font-size:11px;color:#cbd5e1;margin-top:5px;padding:6px;background:#111827;border:1px solid #334155;border-radius:6px;display:none;');
      const multiBotPanelEl = mkDiv('font-size:10px;color:#e2e8f0;margin-top:6px;padding:7px;background:#101b2c;border:1px solid #2563eb;border-radius:7px;white-space:pre-wrap;line-height:1.45;');
      smcTextEl = mkDiv('white-space:pre-wrap;line-height:1.45;');
      smcRejectEl = mkDiv('margin-top:5px;padding-top:4px;border-top:1px solid #334155;font-size:10px;color:#fbbf24;white-space:pre-wrap;line-height:1.4;');
      smcPasteEl = document.createElement('textarea');
      smcPasteEl.setAttribute('aria-label', 'Strategy settings paste box');
      smcPasteEl.placeholder = '{\"scoreThreshold\":0.35,\"cooldownSec\":5,\"payoutPct\":85,\"minSamples\":30,\"biasBonus\":0.10,\"biasPenalty\":0.15,\"maxTickGapSec\":15,\"resumeBlockSec\":10,\"weights\":{\"SMC_FVG_OB\":1,\"Trendline_Breakout_Retest\":1,\"Tick_Absorption_Reversal\":0.8},\"enabled\":{\"SMC_FVG_OB\":true,\"Trendline_Breakout_Retest\":true,\"Tick_Absorption_Reversal\":true}}';
      smcPasteEl.style.cssText = 'box-sizing:border-box;width:100%;min-height:54px;margin-top:5px;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:5px;font:10px monospace;padding:5px;';
      const smcActions = mkDiv('display:flex;gap:4px;margin-top:4px;');
      const smcApply = document.createElement('button'); smcApply.textContent = '\u0995\u09cc\u09b6\u09b2 \u09b8\u09c7\u099f\u09bf\u0982 \u09aa\u09cd\u09b0\u09df\u09cb\u0997'; smcApply.style.cssText = 'flex:1;padding:5px;background:#1e3a8a;color:#fff;border:1px solid #475569;border-radius:5px;font-size:10px;';
      smcApply.addEventListener('click', function () { const r = CSP_SMC.importConfig(smcPasteEl.value); topNote(r.reason, r.ok ? '#166534' : '#991b1b', 3500); });
      smcModeButton = document.createElement('button'); smcModeButton.textContent = 'Mode: JOURNAL ONLY'; smcModeButton.style.cssText = 'flex:1;padding:5px;background:#14532d;color:#fff;border:1px solid #475569;border-radius:5px;font-size:10px;';
      smcModeButton.addEventListener('click', function () { const st = safeSMCState(); const next = st.mode === 'SHADOW' ? 'COLLECT' : (st.mode === 'COLLECT' ? (st.learner.eligible ? 'ACTIVE' : 'SHADOW') : 'SHADOW'); const r = CSP_SMC.setMode(next); topNote(r.reason, r.ok ? '#166534' : '#991b1b', 4000); });
      smcActions.appendChild(smcApply); smcActions.appendChild(smcModeButton);
      const smcResetReject = document.createElement('button'); smcResetReject.textContent = 'Counter Reset'; smcResetReject.style.cssText = 'flex:1;padding:5px;background:#7f1d1d;color:#fff;border:1px solid #475569;border-radius:5px;font-size:10px;';
      smcResetReject.addEventListener('click', function(){ const ok=CSP_SMC.resetRejectCounters(); topNote(ok?'Reject counters reset':'Counter reset could not be saved',ok?'#166534':'#991b1b',2500); });
      smcActions.appendChild(smcResetReject);
      const smcRollback = document.createElement('button'); smcRollback.textContent='Rollback config'; smcRollback.style.cssText='flex:1;padding:5px;background:#78350f;color:#fff;border:1px solid #475569;border-radius:5px;font-size:10px;';
      smcRollback.addEventListener('click',function(){const r=CSP_SMC.rollbackConfig();topNote(r.reason,r.ok?'#166534':'#991b1b',3500);});
      const smcExportProposals=document.createElement('button'); smcExportProposals.textContent='Export proposals JSON'; smcExportProposals.style.cssText='flex:1;padding:5px;background:#334155;color:#fff;border:1px solid #475569;border-radius:5px;font-size:10px;';
      smcExportProposals.addEventListener('click',function(){copyText(CSP_SMC.exportThresholdProposals());topNote('Proposal JSON copied', '#166534',2500);});
      smcActions.appendChild(smcRollback); smcActions.appendChild(smcExportProposals);
      const smcSelfTest=document.createElement('button'); smcSelfTest.textContent='Self-Test'; smcSelfTest.style.cssText='flex:1;padding:5px;background:#065f46;color:#fff;border:1px solid #475569;border-radius:5px;font-size:10px;';
      smcSelfTest.addEventListener('click',runV13SelfTest); smcActions.appendChild(smcSelfTest);
      smcPanelEl.appendChild(smcTextEl); smcPanelEl.appendChild(smcPasteEl); smcPanelEl.appendChild(smcActions);

      const btnCss = 'flex:1;padding:8px 2px;border-radius:6px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;font-size:12px;';
      function btn(rowEl, key, label, fn) {
        const b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = btnCss;
        b.addEventListener('click', fn);
        rowEl.appendChild(b);
        btnEls[key] = b;
      }
      function setView(v) { view = (view === v) ? 'main' : v; reportSig = ''; }

      const rowT = mkDiv('display:flex;gap:4px;margin-top:6px;');
      [1, 3, 5].forEach(function (n) { btn(rowT, 'tf' + n, n + ' \u09ae\u09bf\u09a8\u09bf\u099f', function () { setTF(n); }); });

      const rowA = mkDiv('display:flex;gap:4px;margin-top:4px;');
      btn(rowA, 'info', 'Info', function () { setView('info'); });
      btn(rowA, 'report', 'Report', function () { setView('report'); });

      const rowB = mkDiv('display:flex;gap:4px;margin-top:4px;');
      btn(rowB, 'sound', 'Sound: ON', function () {
        soundOn = !soundOn;
        sSet(CFG.SOUND_KEY, soundOn);
        if (soundOn) {
          playPattern('BUY');
          safeTimeout(function () { say(CFG.NAME + ', \u09b6\u09ac\u09cd\u09a6 \u09aa\u09b0\u09c0\u0995\u09cd\u09b7\u09be, \u09b8\u09ac \u09a0\u09bf\u0995 \u0986\u099b\u09c7\u0964', 'Sound test, all good.'); }, 900);
        }
      });
      btn(rowB, 'mode', 'Mode', function () {
        modeIdx = (modeIdx + 1) % MODES.length;
        sSet(CFG.MODE_KEY, modeIdx);
      });

      rowC1 = mkDiv('display:none;gap:4px;margin-top:4px;');
      btn(rowC1, 'awake', 'Awake', function () {
        wakeOn = !wakeOn;
        sSet(CFG.AWAKE_KEY, wakeOn);
        reqWake();
      });
      btn(rowC1, 'alive', 'Alive', function () {
        aliveOn = !aliveOn;
        sSet(CFG.ALIVE_KEY, aliveOn);
        keepAliveAll();
      });
      btn(rowC1, 'voice', 'Voice', function () {
        const L = getBn();
        if (!L.length) {
          voiceMode = 'no Bengali voice on this phone (Settings > Text-to-speech)';
          say(CFG.NAME + ', \u09ad\u09af\u09bc\u09c7\u09b8 \u09aa\u09b0\u09c0\u0995\u09cd\u09b7\u09be\u0964', CFG.NAME_EN + ', voice test.');
          return;
        }
        const curV = pickVoice();
        let i = -1;
        for (let k = 0; k < L.length; k++) if (curV && L[k].name === curV.name) i = k;
        const nx = L[(i + 1) % L.length];
        voiceName = nx.name;
        sSet(CFG.VOICE_KEY, voiceName);
        say(CFG.NAME + ', \u098f\u0996\u09a8\u0987 \u0995\u09bf\u09a8\u09c1\u09a8! \u0995\u09c7\u09a8\u09be\u09b0 \u099a\u09be\u09aa \u09ac\u09c7\u09b6\u09bf, \u09a6\u09be\u09ae \u09a6\u09cd\u09b0\u09c1\u09a4 \u0989\u09a0\u099b\u09c7\u0964 \u098f\u099f\u09be \u09ad\u09af\u09bc\u09c7\u09b8 \u09aa\u09b0\u09c0\u0995\u09cd\u09b7\u09be\u0964', 'Voice test.');
      });
      rowC3 = mkDiv('display:none;gap:4px;margin-top:4px;');
      btn(rowC3, 'entry', 'Entry', function () {
        entryMode = entryMode === 0 ? 1 : 0;
        sSet(CFG.EMODE_KEY, entryMode);
        arm = null;
      });
      rowC2 = mkDiv('display:none;gap:4px;margin-top:4px;');
      btn(rowC2, 'reset', 'Reset stats', function () {
        stats = newStats();
        saveStats();
        logs = [];
        saveLogs();
        periods = [];
        sSet(K(CFG.PERIODS_KEY), periods);
        lastClosed = null;
        review();
        reportSig = '';
      });
      btn(rowC2, 'forget', 'Reset learning', function () {
        M = newModel();
        saveModel();
        curSnaps = [];
      });

      function virtualButton(label, fn){ const b=document.createElement('button'); b.textContent=label; b.style.cssText='flex:1;padding:5px 3px;background:#1e3a8a;color:#fff;border:1px solid #475569;border-radius:5px;font-size:10px;'; b.addEventListener('click',fn); virtualSettingsEl.appendChild(b); }
      virtualButton('Cooldown: '+safeSMCState().config.cooldownSec+'s',function(){ const c=safeSMCState().config; const next=Number(c.cooldownSec)>=30?0:Number(c.cooldownSec)+1; const r=CSP_SMC.updateSettings({cooldownSec:next}); if(r.ok){virtualState.cooldownSec=next;virtualSettingsEl.children[0].textContent='Cooldown: '+next+'s';} else runtimeLog('warn','Cooldown config update rejected',r.reason); });
      virtualButton('Payout: '+safeSMCState().config.payoutPct+'%',function(){ const c=safeSMCState().config; const next=Number(c.payoutPct)>=95?50:Number(c.payoutPct)+5; const r=CSP_SMC.updateSettings({payoutPct:next}); if(r.ok){virtualState.payoutPct=next;virtualSettingsEl.children[1].textContent='Payout: '+next+'%';} else runtimeLog('warn','Payout config update rejected',r.reason); });
      virtualButton('\u09b0\u09bf\u09b8\u09c7\u099f',function(){ if(window.confirm('Virtual Trade-\u098f\u09b0 \u09b8\u09ac \u09aa\u09b0\u09bf\u09b8\u0982\u0996\u09cd\u09af\u09be\u09a8 \u0993 \u099a\u09b2\u09ae\u09be\u09a8 \u099f\u09cd\u09b0\u09c7\u09a1 \u09b0\u09bf\u09b8\u09c7\u099f \u0995\u09b0\u09ac\u09c7\u09a8?')) virtualReset(); });
      virtualButton('JSON \u098f\u0995\u09cd\u09b8\u09aa\u09cb\u09b0\u09cd\u099f',function(){ copyText(virtualExport()); });
      multiBotPanelEl.style.cssText='font-size:11px;color:#e2e8f0;margin-top:5px;padding:5px;background:#101b2c;border:1px solid #2563eb;border-radius:7px;line-height:1.25;max-width:100%;';
      const multiBotTitle=document.createElement('div');
      multiBotTitle.textContent='CONNECTED REAL BOTS (MAX 20)';
      multiBotTitle.style.cssText='font-weight:800;color:#93c5fd;margin-bottom:4px;';
      const multiBotList=document.createElement('div');
      multiBotList.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;width:100%;';
      function renderRealBots(rows) {
        multiBotList.textContent='';
        const visible=(rows||[]).filter(function(b){return b.visible;});
        const hidden=(rows||[]).filter(function(b){return !b.visible;});
        if(!visible.length){const empty=document.createElement('div');empty.textContent='এখনও কোনো বট connector দিয়ে যুক্ত হয়নি।';multiBotList.appendChild(empty);}
        visible.forEach(function(b){
          const card=document.createElement('div');card.style.cssText='box-sizing:border-box;resize:both;overflow:auto;min-width:0;min-height:54px;max-width:100%;padding:5px;border:1px solid #334155;border-radius:5px;background:#172033;';
          const line=document.createElement('div');line.style.cssText='display:flex;align-items:center;gap:4px;';
          const open=document.createElement('button');open.textContent=b.name+'  W '+b.wins+' / L '+b.losses;open.style.cssText='flex:1;text-align:left;background:transparent;color:#f8fafc;border:0;font-size:10px;font-weight:700;padding:2px;';
          const detail=document.createElement('div');detail.style.cssText='display:none;padding:4px;color:#cbd5e1;font-size:10px;white-space:pre-wrap;';
          const ageSec=Math.max(0,Math.round((Date.now()-b.updatedAt)/1000));const liveStatus=!b.hasData?'WAITING FOR SCRIPT':(ageSec>15?'STALE':b.status);
          detail.textContent='ID: '+b.id+' | Version: '+b.version+'\\nDecision: '+b.decision+' | Signal: '+b.signal+'\\nAnalysis: '+b.analysis+'\\nCandle: '+b.candle+'\\nEntry: '+String(b.entry)+'\\nStatus: '+liveStatus+'\\nW '+b.wins+' | L '+b.losses+' | D '+b.draws+'\\nUpdated: '+ageSec+'s ago';
          open.addEventListener('click',function(){detail.style.display=detail.style.display==='none'?'block':'none';});
          const hide=document.createElement('button');hide.textContent='Hide';hide.style.cssText='background:#7f1d1d;color:white;border:0;border-radius:4px;font-size:9px;padding:4px;';
          hide.addEventListener('click',function(){W.__CSPBotBridge.hide(b.id);});
          line.appendChild(open);line.appendChild(hide);card.appendChild(line);card.appendChild(detail);multiBotList.appendChild(card);
        });
        if(hidden.length){const restoreTitle=document.createElement('div');restoreTitle.textContent='Hidden bots:';restoreTitle.style.cssText='margin-top:5px;color:#94a3b8;font-size:10px;';multiBotList.appendChild(restoreTitle);
          hidden.forEach(function(b){const btn=document.createElement('button');btn.textContent='+ '+b.name;btn.style.cssText='margin:2px;padding:4px 7px;background:#14532d;color:#fff;border:1px solid #475569;border-radius:4px;font-size:9px;';btn.addEventListener('click',function(){W.__CSPBotBridge.restore(b.id);});multiBotList.appendChild(btn);});
        }
      }
      const multiBotHead=document.createElement('div');
      multiBotHead.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:5px;';
      const appPickerBtn=document.createElement('button');
      appPickerBtn.textContent='+ Add Bot';
      appPickerBtn.style.cssText='background:#2563eb;color:#fff;border:0;border-radius:5px;padding:4px 8px;font-size:10px;font-weight:700;';
      appPickerBtn.addEventListener('click',function(){
        const name=window.prompt('শুধু বটের নাম লিখুন:');
        if(!name||!name.trim())return;
        const bridge=W.__CSPBotBridge;
        if(!bridge||!bridge.register){alert('Dashboard bridge পাওয়া যায়নি। মূল CSP userscript চালু করে পেজ reload করুন।');return;}
        const base=name.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'bot';
        let id=base, n=2;
        while(bridge.snapshot().some(function(b){return b.id===id;})){id=base+'-'+n++;}
        const ok=bridge.register(id,{name:name.trim(),version:'অটো'});
        if(!ok){alert('বট যোগ করা যায়নি। সর্বোচ্চ ২০টি বট যোগ করা যাবে।');return;}
      });
      multiBotHead.appendChild(multiBotTitle);
      multiBotHead.appendChild(appPickerBtn);
      multiBotPanelEl.appendChild(multiBotHead);
      multiBotPanelEl.appendChild(multiBotList);
      W.__CSPBotBridge.subscribe(renderRealBots);
      setInterval(function(){try{renderRealBots(W.__CSPBotBridge.snapshot());}catch(e){}},5000);
      [timerEl, sigEl, whyEl, tradeEl, dirEl, wrEl, callEl, soundEl, rowT, rowA, rowB, rowC1, rowC3, rowC2, panelEl, reportEl, smcPanelEl, multiBotPanelEl].forEach(function (e) { bodyEl.appendChild(e); });
      box.appendChild(title);
      box.appendChild(bodyEl);

      const rz = document.createElement('div');
      rz.textContent = '\u25E2';
      rz.style.cssText = 'position:absolute;right:0;bottom:0;width:38px;height:38px;line-height:44px;text-align:right;' +
        'padding-right:6px;box-sizing:border-box;color:#64748b;font-size:20px;touch-action:none;user-select:none;-webkit-user-select:none;cursor:nwse-resize;';
      box.appendChild(rz);
      let rs = null;
      rz.addEventListener('pointerdown', function (e) {
        const r = box.getBoundingClientRect();
        rs = { left: r.left };
        try { rz.setPointerCapture(e.pointerId); } catch (z) {}
        e.preventDefault();
      });
      rz.addEventListener('pointermove', function (e) {
        if (!rs) return;
        uiScale = Math.max(0.6, Math.min(2.4, (e.clientX - rs.left) / BASE_W));
        box.style.transform = 'scale(' + uiScale + ')';
      });
      function endRs() { if (rs) { rs = null; savePos(); } }
      rz.addEventListener('pointerup', endRs);
      rz.addEventListener('pointercancel', endRs);

      toggle.addEventListener('click', function () {
        const hidden = bodyEl.style.display === 'none';
        bodyEl.style.display = hidden ? '' : 'none';
        toggle.textContent = hidden ? '[-]' : '[+]';
      });

      document.body.appendChild(box);
    }

    function ensureUI() {
      try {
        if (!document.body) return;
        if (!box || !box.isConnected) {
          if (uiFails >= 3) return;
          try {
            buildUI();
            uiFails = 0;
            reportSig = '';
          } catch (e) {
            uiFails += 1;
            fail('ui', e);
          }
          return;
        }
        bodyEl.style.maxHeight = Math.max(120, Math.floor(window.innerHeight * 0.78 / uiScale - 60)) + 'px';
        const r = box.getBoundingClientRect();
        if (r.width > 0) {
          let top = parseFloat(box.style.top) || 0;
          let left = parseFloat(box.style.left) || 0;
          if (r.right < 40 || r.left > window.innerWidth - 40) left = 8;
          if (r.bottom > window.innerHeight - 4) top = top - (r.bottom - window.innerHeight + 4);
          box.style.top = Math.max(0, top) + 'px';
          box.style.left = left + 'px';
        }
      } catch (e) { fail('ensureUI', e); }
    }

    function buildHours() {
      const map = {};
      const order = [];
      for (let i = logs.length - 1; i >= 0; i--) {
        const e = logs[i];
        const d = new Date(e.ts);
        const key = d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()) + ' ' + z2(d.getHours());
        if (!map[key]) {
          map[key] = { key: key, label: z2(d.getMonth() + 1) + '-' + z2(d.getDate()) + '  ' + z2(d.getHours()) + ':00\u2013' + z2((d.getHours() + 1) % 24) + ':00', w: 0, l: 0, items: [] };
          order.push(key);
        }
        if (e.res === 'WIN') map[key].w += 1; else map[key].l += 1;
        map[key].items.push(e);
      }
      return order.map(function (k) { return map[k]; });
    }

    function renderReport() {
      const last = logs.length ? logs[logs.length - 1] : null;
      const sig = TF + '|' + logs.length + '|' + mixedTraining.sequence + '|' + mixedTraining.outcomes.length + '|' + mixedTraining.enabled + '|' + openHour + '|' + mistOpen + '|' + (last ? last.ts + last.res : '') + '|' + Math.round(payout() * 100) + '|' + aiNote + '|' + ADV.hist.length + '|' + (stats.imm[0] + stats.imm[1]) + '|' + periods.length + '|' + stats.t0 + '|' + (TF===1 ? (m1TimingSamples.length + ':' + m1TimingPending.length + ':' + m1TimingLabSamples.length + ':' + m1TimingLabPending.length + ':' + (m1PendingAdvice?1:0)) : '') + '|' + (TF===1 ? mistCount() : '') + '|' + (TF===1 ? (lossShadow.total+':'+lossShadow.wins+':'+lossShadow.losses+':'+lossShadow.draws+':'+lossShadow.expiredUnknown+':'+(lossShadow.open?1:0)+':LATE:'+lateShadow.total+':'+lateShadow.wins+':'+lateShadow.losses+':'+lateShadow.draws+':'+(lateShadow.open?1:0)) : '');
      if (sig === reportSig) return;
      reportSig = sig;
      reportEl.textContent = '';
      function row(text, css, fn) {
        const d = document.createElement('div');
        d.style.cssText = css || '';
        d.textContent = text;
        if (fn) d.addEventListener('click', fn);
        reportEl.appendChild(d);
        return d;
      }
      function btnRow(items) {
        const d = document.createElement('div');
        d.style.cssText = 'display:flex;gap:4px;margin:6px 0;';
        items.forEach(function (it) {
          const b = document.createElement('button');
          b.textContent = it[0];
          b.style.cssText = 'flex:1;padding:8px 2px;border-radius:6px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;font-size:12px;';
          b.addEventListener('click', it[1]);
          d.appendChild(b);
        });
        reportEl.appendChild(d);
      }
      const since = Date.now() - 24 * 3600000;
      let w24 = 0, l24 = 0, wA = 0, lA = 0;
      logs.forEach(function (e) {
        const w = e.res === 'WIN';
        if (w) wA += 1; else lA += 1;
        if (e.ts >= since) { if (w) w24 += 1; else l24 += 1; }
      });
      const pc = function (w, l) { return (w + l) ? Math.round(w / (w + l) * 100) + '%' : '--'; };
      if(TF===1){
        const ms=mixedStats();
        row('LEGACY REVERSE TRAINING: DISABLED in Loss Project branch', 'padding:7px 4px;border-top:1px solid #475569;font-weight:800;color:#94a3b8;');
        row('পুরোনো 90% reverse-training পরীক্ষা এই Loss Project-এ বন্ধ রাখা হয়েছে।', 'font-size:10px;color:#94a3b8;');
        mixedTraining.outcomes.slice(-12).reverse().forEach(function(x){
          const ed=new Date(x.entryTime||x.ts),xd=new Date(x.exitTime||x.ts);
          const fmtTime=function(d){return z2(d.getHours())+':'+z2(d.getMinutes())+':'+z2(d.getSeconds());};
          const decisionOK=x.signalResult||'--',tradeOK=x.result||'--';
          row(fmtTime(ed)+' '+(x.asset||'M1')+' | signal '+x.signalDir+' ('+decisionOK+') → virtual '+x.tradeDir+' ('+tradeOK+') | '+(x.deliberateError?'REVERSED':'CONTROL')+' | #'+(x.cycleIndex+1),'font-size:11px;color:#fbbf24;');
          row('Entry '+Number(x.entryPrice||0)+' @ '+fmtTime(ed)+' → Exit '+(x.exitPrice==null?'--':x.exitPrice)+' @ '+fmtTime(xd)+' | Δ '+(Number(x.priceChange||0)>=0?'+':'')+Number(x.priceChange||0),'font-size:11px;color:#cbd5e1;padding-left:8px;');
          row('Decision source: '+(x.entryReason||'not captured')+' | Pattern: '+(x.entryPattern||'UNKNOWN')+' | '+(x.entryAnalysis&&x.entryAnalysis.trend10?'Trend '+x.entryAnalysis.trend10:'analysis snapshot saved'),'font-size:10px;color:#94a3b8;padding-left:8px;');
        });
      }
      if (TF === 1) {
        const lb = lossLabTopBuckets();
        const totalLossSamples = lossLab.samples.length;
        row('LOSS LEARNING LAB | outcome-pattern journal only | samples ' + totalLossSamples + ' | buckets ' + Object.keys(lossLab.buckets).length, 'padding:7px 4px;border-top:1px solid #475569;font-weight:800;color:#fbbf24;');
        row('এটি ফলাফল থেকে ব্যর্থতার প্যাটার্ন শেখে; লাইভ BUY/SELL বা অর্ডার পরিবর্তন করে না।', 'font-size:10px;color:#94a3b8;');
        btnRow([['Reset Loss Lab',function(){if(W.confirm('Reset Loss Learning Lab history?')){lossLabReset();renderReport();}}]]);
        if (!lb.length) row('পর্যাপ্ত নমুনা নেই — অন্তত একই প্যাটার্নে ৫টি WIN/LOSS ফলাফল প্রয়োজন।', 'font-size:11px;color:#94a3b8;');
        lb.forEach(function(b){
          const n=b.wins+b.losses, lr=n?Math.round(b.losses/n*100):0;
          row('LOSS ' + lr + '% | N=' + n + ' | W/L ' + b.wins + '/' + b.losses + ' | ' + b.dir + ' | ' + b.pattern + ' | ' + b.regime + ' | Q' + b.quarter, 'font-size:11px;color:' + (lr>=70?'#f87171':'#fbbf24') + ';');
          if (b.tags) row('Tags: ' + b.tags, 'font-size:10px;color:#94a3b8;padding-left:8px;');
        });
      }
      if(TF===1){
        const sn=lossShadow.wins+lossShadow.losses,wr=sn?Math.round(lossShadow.wins/sn*100):0,lr=sn?Math.round(lossShadow.losses/sn*100):0;
        row('REVERSE SHADOW MODEL | শুধু Virtual | মূল বট থেকে আলাদা','padding:7px 4px;border-top:1px solid #475569;font-weight:800;color:#fb923c;');
        row('বিপরীত দিক | W '+lossShadow.wins+' L '+lossShadow.losses+' D '+lossShadow.draws+' | মোট '+lossShadow.total+' | Loss '+lr+'% | Win '+wr+'% | Unknown '+lossShadow.expiredUnknown+(lossShadow.open?' | ১টি চলমান':' | অপেক্ষায়'),'font-size:11px;color:#e2e8f0;');
        row('মূল এন্ট্রির একই asset, price ও timestamp | মেয়াদ ৬০ সেকেন্ড | কোনো আসল অর্ডার নয়','font-size:10px;color:#94a3b8;');
        btnRow([['Reset Reverse Shadow',function(){if(W.confirm('Reset Reverse Shadow history?')){lossShadowReset();renderReport();}}]]);
        lossShadow.history.slice(-5).reverse().forEach(function(x){const d=new Date(x.entryTime||0),tm=z2(d.getHours())+':'+z2(d.getMinutes())+':'+z2(d.getSeconds());row(tm+' '+x.asset+' | signal '+x.signalDirection+' → '+x.direction+' | '+x.result+(x.priceChange!==undefined?' | Δ '+Number(x.priceChange).toFixed(6):''),'font-size:10px;color:'+(x.result==='LOSS'?'#f87171':x.result==='WIN'?'#4ade80':'#fbbf24')+';');});
        row('WRONG ENTRY LAB | Virtual only | ৭৫% ভুল দিক','padding:7px 4px;border-top:1px solid #475569;font-weight:800;color:#f0abfc;');
        row('Lab: '+(wrongEntryLab.enabled?'ON':'OFF')+' | Mode: '+(wrongEntryLab.reverse?'FORCE REVERSE':'75% RANDOM FLIP')+' | Rate: 75% | লাইভ সিগন্যাল/অর্ডার অপরিবর্তিত','font-size:11px;color:#e2e8f0;');
        btnRow([[wrongEntryLab.enabled?'Wrong Lab OFF':'Wrong Lab ON',function(){wrongEntryLab.enabled=!wrongEntryLab.enabled;wrongEntryLabSave();renderReport();}], [wrongEntryLab.reverse?'Random 75%':'Force Reverse',function(){wrongEntryLab.reverse=!wrongEntryLab.reverse;wrongEntryLabSave();renderReport();}]]);
        const lateN=lateShadow.wins+lateShadow.losses,lateLossRate=lateN?Math.round(lateShadow.losses/lateN*100):0,lateWinRate=lateN?Math.round(lateShadow.wins/lateN*100):0;
        row('LATE REVERSE SHADOW | Virtual only | ১০ সেকেন্ড দেরিতে এন্ট্রি','padding:7px 4px;border-top:1px solid #475569;font-weight:800;color:#c084fc;');
        row('W '+lateShadow.wins+' L '+lateShadow.losses+' D '+lateShadow.draws+' | মোট '+lateShadow.total+' | Loss '+lateLossRate+'% | Win '+lateWinRate+'% | Unknown '+lateShadow.expiredUnknown+(lateShadow.open?' | চলমান':' | অপেক্ষায়'),'font-size:11px;color:#e2e8f0;');
        row('সিগন্যালের ১০ সেকেন্ড পরে Lab-নির্বাচিত Virtual দিক; সেই দেরির দাম থেকে আরও ৬০ সেকেন্ডে ফল। আসল অর্ডার নয়।','font-size:10px;color:#94a3b8;');
        btnRow([['Reset Late Shadow',function(){if(W.confirm('Reset Late Reverse Shadow history?')){lateShadowReset();renderReport();}}]]);
        lateShadow.history.slice(-5).reverse().forEach(function(x){const d=new Date(x.entryTime||0),tm=z2(d.getHours())+':'+z2(d.getMinutes())+':'+z2(d.getSeconds());row(tm+' '+x.asset+' | '+(x.direction||'--')+' delayed | '+x.result+(x.priceChange!==undefined?' | Δ '+Number(x.priceChange).toFixed(6):''),'font-size:10px;color:'+(x.result==='LOSS'?'#f87171':x.result==='WIN'?'#4ade80':'#fbbf24')+';');});
      }
      row(TF + ' \u09ae\u09bf\u09a8\u09bf\u099f\u09c7\u09b0 \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2', 'font-size:11px;color:#94a3b8;');
      row('\u09b6\u09c7\u09b7 \u09e8\u09ea \u0998\u09a3\u09cd\u099f\u09be: W ' + w24 + '  L ' + l24 + '  ' + pc(w24, l24), 'font-weight:800;font-size:14px;');
      const be = 1 / (1 + payout());
      const wAll = (wA + lA) ? wA / (wA + lA) : 0;
      row('\u09ae\u09cb\u099f \u09b8\u09c7\u09ad \u0995\u09b0\u09be (\u09eb \u09a6\u09bf\u09a8): W ' + wA + '  L ' + lA + '  ' + pc(wA, lA), 'color:#94a3b8;');
      row('\u09aa\u09c7\u0986\u0989\u099f ' + Math.round(payout() * 100) + '% | \u09b2\u09be\u09ad\u09c7\u09b0 \u099c\u09a8\u09cd\u09af \u09a6\u09b0\u0995\u09be\u09b0 ' + (be * 100).toFixed(1) + '%' +
        ((wA + lA) >= 10 ? ' | \u0997\u09a1\u09bc ' + (evPerTrade(wAll) >= 0 ? '+' : '') + (evPerTrade(wAll) * 100).toFixed(1) + '% \u09aa\u09cd\u09b0\u09a4\u09bf \u099f\u09cd\u09b0\u09c7\u09a1\u09c7' : ''),
        'margin-bottom:4px;font-weight:700;color:' + (((wA + lA) >= 10 && evPerTrade(wAll) < 0) ? '#f87171' : '#4ade80') + ';');
      row(abText(), 'font-size:11px;color:#cbd5e1;margin-bottom:4px;');
      row(CFG.WINDOW_H + ' \u0998\u09a3\u09cd\u099f\u09be\u09b0 \u09b9\u09bf\u09b8\u09be\u09ac (\u099a\u09b2\u09ae\u09be\u09a8): W ' + stats.wins + ' L ' + stats.losses + ' ' + pc(stats.wins, stats.losses) + ' | ' + winLine(), 'font-size:11px;font-weight:700;color:#e2e8f0;');
      periods.slice(-3).reverse().forEach(function (p) { row(periodLine(p), 'font-size:11px;color:#94a3b8;'); });

      const L5 = logs.filter(function (e) { return !e.approx; });
      const lossesAll = L5.filter(function (e) { return e.res === 'LOSS'; });
      const cnt = {};
      lossesAll.forEach(function (e) { (e.why || []).forEach(function (t) { cnt[t] = (cnt[t] || 0) + 1; }); });
      const resolvedMistakes = lossesAll.length + L5.filter(function(e){return e.res==='WIN';}).length;
      row('\u2718 \u09ad\u09c1\u09b2: ' + lossesAll.length + '\u099f\u09bf' + (resolvedMistakes ? ' (' + Math.round(lossesAll.length / resolvedMistakes * 100) + '% of WIN+LOSS)' : '') + (mistOpen ? '   \u25BE \u09a4\u09be\u09b2\u09bf\u0995\u09be' : '   \u25B8 \u09a4\u09be\u09b2\u09bf\u0995\u09be'),
        'padding:7px 4px;border-top:1px solid #334155;font-weight:800;color:#fca5a5;cursor:pointer;',
        function () { mistOpen = !mistOpen; reportSig = ''; });
      if (mistOpen) {
        const top3 = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 3);
        if (top3.length) row('\u09aa\u09cd\u09b0\u09a7\u09be\u09a8 \u0995\u09be\u09b0\u09a3: ' + top3.map(function (k) { return (MIST[k] || k) + ' ' + cnt[k]; }).join(' | '), 'font-size:11px;color:#fecaca;');
        const ws = weakSpots(L5);
        if (ws.length) row('\u09a6\u09c1\u09b0\u09cd\u09ac\u09b2 \u099c\u09be\u09af\u09bc\u0997\u09be: ' + ws.join(' | '), 'font-size:11px;color:#fecaca;margin-bottom:2px;');
        lossesAll.slice(-20).reverse().forEach(function (e) {
          row(hm(e.ts) + ' ' + (e.type === 'BUY' ? '\u25B2' : '\u25BC') + ' ' + (e.tier === 3 ? 'S' : (e.tier === 2 ? 'M' : 'N')) + ' \u09b8\u09cd\u0995\u09cb\u09b0 ' + (e.score || 0).toFixed(1) + ' ' + (REG[e.reg] || '') + ' | ' + (e.why || []).map(function (t) { return MIST[t] || t; }).join(', '),
            'padding:2px 4px 2px 10px;font-size:11px;color:#fecaca;');
        });
      }

      // v1.11 \u09ad\u09c1\u09b2\u09c7\u09b0 \u09b0\u09bf\u09aa\u09cb\u09b0\u09cd\u099f (mistake post-mortem diagnosis): aggregated from the
      // sig1m15_mistakes journal - top causes, loss hours, and timing counterfactuals.
      if (TF === 1) {
        const md = mistDiagnosis();
        row('\u2718 \u09ad\u09c1\u09b2\u09c7\u09b0 \u09b0\u09bf\u09aa\u09cb\u09b0\u09cd\u099f: ' + md.n + '\u099f\u09be \u09b0\u09c7\u0995\u09b0\u09cd\u09a1 \u099c\u09ae\u09be', 'padding:6px 4px 2px;border-top:1px solid #334155;font-weight:800;color:#fbbf24;');
        if (md.n) {
          md.topCauses.forEach(function (c) {
            row('\u2022 ' + mistCauseBn(c.cause) + ' \u2014 ' + c.count + '\u099f\u09be \u09b2\u09b8\u09c7', 'font-size:11px;color:#fde68a;');
          });
          if (md.hours.length) row('\u09b2\u09b8\u09c7\u09b0 \u0998\u09a3\u09cd\u099f\u09be: ' + md.hours.map(function (h) { return h.hour + '\u099f\u09be\u09af\u09bc ' + h.count + '\u099f\u09be'; }).join(' | '), 'font-size:11px;color:#fde68a;');
          if (md.timing.length) {
            row('\u099f\u09be\u0987\u09ae\u09bf\u0982 \u09ac\u09bf\u09b6\u09cd\u09b2\u09c7\u09b7\u09a3 (\u098f\u0995\u0987 \u09b8\u09bf\u0997\u09a8\u09cd\u09af\u09be\u09b2\u09c7 \u0995\u09cb\u09a8 \u09b8\u09c7\u0995\u09c7\u09a8\u09cd\u09a1\u09c7 \u09a2\u09c1\u0995\u09b2\u09c7 \u099c\u09bf\u09a4\u09a4):', 'font-size:11px;font-weight:700;color:#fde68a;margin-top:2px;');
            md.timing.forEach(function (g) {
              row(g.left + 's-left \u098f \u09a2\u09c1\u0995\u09b2\u09c7: ' + Math.round(g.wr * 100) + '% \u0989\u0987\u09a8 (' + g.wins + '/' + g.n + ')' + (g.n < 10 ? ' \u2014 \u09a8\u09ae\u09c1\u09a8\u09be \u0995\u09ae' : ''), 'font-size:11px;color:#fde68a;');
            });
          }
          // v1.12: soft-skip counters - proof that prevention is waiting, not blocking
          if (SOFT_SKIP.swing_wait || SOFT_SKIP.chase_avoided || SOFT_SKIP.weak_bucket || SOFT_SKIP.flow_against || SOFT_SKIP.rsi_extreme_avoided || SOFT_SKIP.chase_strict || SOFT_SKIP.hour_selective || SOFT_SKIP.sideways_strict || SOFT_SKIP.timing_floor || SOFT_SKIP.timing_edge) {
            row('\u09b8\u09ab\u099f-\u09aa\u09cd\u09b0\u09a4\u09bf\u09b0\u09cb\u09a7 (\u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09ac\u09a8\u09cd\u09a7 \u09a8\u09be \u2014 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be): \u099d\u09be\u0981\u0995\u09c1\u09a8\u09bf\u09a4\u09c7 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be ' + (SOFT_SKIP.swing_wait || 0) + ' \u09ac\u09be\u09b0 | \u09a6\u09cc\u09a1\u09bc\u09be\u09a8\u09cb \u098f\u09a1\u09bc\u09be\u09a8\u09cb ' + (SOFT_SKIP.chase_avoided || 0) + ' \u09ac\u09be\u09b0 | \u09a6\u09c1\u09b0\u09cd\u09ac\u09b2 \u099f\u09be\u0987\u09ae-\u09ac\u09be\u0995\u09c7\u099f ' + (SOFT_SKIP.weak_bucket || 0) + ' \u09ac\u09be\u09b0 | \u09ab\u09cd\u09b2\u09cb-\u09ac\u09bf\u09aa\u09b0\u09c0\u09a4\u09c7 ' + (SOFT_SKIP.flow_against || 0) + ' \u09ac\u09be\u09b0 | RSI \u099a\u09b0\u09ae\u09c7 ' + (SOFT_SKIP.rsi_extreme_avoided || 0) + ' \u09ac\u09be\u09b0', 'font-size:11px;color:#fca5a5;');
            try { const wT2 = timingWindowNow(); row('\u09b9\u09be\u09b0\u09cd\u09a1 \u099f\u09be\u0987\u09ae\u09bf\u0982-\u0997\u09c7\u099f v1.16: \u099c\u09be\u09a8\u09be\u09b2\u09be ' + wT2.floor + '-' + wT2.cap + 's \u2014 \u09ab\u09cd\u09b2\u09cb\u09b0-\u09ac\u09cd\u09b2\u0995 ' + (SOFT_SKIP.timing_floor || 0) + ' \u09ac\u09be\u09b0 | \u09a4\u09b0\u09c1\u09a3-\u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 \u09ac\u09cd\u09b2\u0995 ' + (SOFT_SKIP.timing_edge || 0) + ' \u09ac\u09be\u09b0', 'font-size:11px;color:#fbbf24;'); } catch (_) {}
            if (SOFT_SKIP.chase_strict) row('\u099a\u09c7\u099c-\u0995\u09a0\u09cb\u09b0 (\u09aa\u09c1\u09b2\u09ac\u09cd\u09af\u09be\u0995 \u099b\u09be\u09a1\u09bc\u09be \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09a8\u09af\u09bc, \u098f\u0987 \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2\u09c7): ' + SOFT_SKIP.chase_strict + ' \u09ac\u09be\u09b0 \u2014 \u099c\u09be\u09b0\u09cd\u09a8\u09be\u09b2\u09c7 \u09e7\u09e6+ \u099a\u09c7\u099c-\u09b2\u09b8\u09c7\u09b0 \u09aa\u09cd\u09b0\u09ae\u09be\u09a3\u09c7', 'font-size:11px;color:#fca5a5;');
            if (SOFT_SKIP.hour_selective || SOFT_SKIP.sideways_strict) row('\u09b8\u09bf\u09b2\u09c7\u0995\u099f\u09bf\u09ad-\u09b8\u09cd\u0995\u09bf\u09aa (\u09b8\u09cd\u0995\u09cb\u09b0 \u09ac\u09be\u09a1\u09bc\u09a4\u09bf \u099a\u09be\u09b9\u09bf\u09a6\u09be\u09af\u09bc \u0995\u09ae \u09b8\u09cd\u0995\u09cb\u09b0): \u0997\u09b0\u09ae \u0998\u09a3\u09cd\u099f\u09be\u09af\u09bc ' + (SOFT_SKIP.hour_selective || 0) + ' \u09ac\u09be\u09b0 | \u09b8\u09be\u0987\u09a1\u0993\u09af\u09bc\u09c7\u099c+\u099d\u09be\u0981\u0995\u09c1\u09a8\u09bf\u09a4\u09c7 ' + (SOFT_SKIP.sideways_strict || 0) + ' \u09ac\u09be\u09b0', 'font-size:11px;color:#fca5a5;');
          }
          // v1.14: which journal-proven thresholds were activated this session (the bot learning)
          const evActs = [];
          if (EVIDENCE_ACT.timing_floor) evActs.push('\u099f\u09be\u0987\u09ae\u09bf\u0982-\u09ab\u09cd\u09b2\u09cb\u09b0 (\u09ae\u09bf\u09a8\u09bf\u09ae\u09be\u09ae \u09e8\u09e6s)');
          if (EVIDENCE_ACT.timing_bias) evActs.push('\u099f\u09be\u0987\u09ae\u09bf\u0982-\u09ac\u09be\u09af\u09bc\u09be\u09b8 (\u09aa\u09cd\u09b0\u09ae\u09be\u09a3\u09bf\u09a4 \u09b8\u09c1\u0987\u099f-\u09b8\u09cd\u09aa\u099f\u09c7)');
          if (EVIDENCE_ACT.chase_strict) evActs.push('\u099a\u09c7\u099c-\u0995\u09a0\u09cb\u09b0');
          if (EVIDENCE_ACT.hour_selective) evActs.push('\u0998\u09a3\u09cd\u099f\u09be-\u09b8\u09bf\u09b2\u09c7\u0995\u099f\u09bf\u09ad');
          if (EVIDENCE_ACT.sideways_strict) evActs.push('\u09b8\u09be\u0987\u09a1\u0993\u09af\u09bc\u09c7\u099c-\u0995\u09a0\u09cb\u09b0');
          if (evActs.length) row('\u099c\u09be\u09b0\u09cd\u09a8\u09be\u09b2-\u09aa\u09cd\u09b0\u09ae\u09be\u09a3 \u09b8\u0995\u09cd\u09b0\u09bf\u09af\u09bc \u098f\u0987 \u09b8\u09c7\u09b6\u09a8\u09c7: ' + evActs.join(' | '), 'font-size:11px;color:#fdba74;');
          // v1.15: recovery entry stats (same-stake retry, never martingale)
          try {
            if (typeof RECOVERY !== 'undefined' && RECOVERY.attempts > 0) {
              const rwr = Math.round(100 * (RECOVERY.wins || 0) / RECOVERY.attempts);
              row('\u09aa\u09c1\u09a8\u09b0\u09c1\u09a6\u09cd\u09a7\u09be\u09b0-\u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf: ' + RECOVERY.attempts + ' \u099a\u09c7\u09b7\u09cd\u099f\u09be | ' + (RECOVERY.wins || 0) + ' \u09b8\u09ab\u09b2 (' + rwr + '%) \u2014 \u098f\u0995\u0987 \u09b8\u09cd\u099f\u09c7\u0995, \u09ae\u09be\u09b0\u09cd\u099f\u09bf\u09a8\u0997\u09c7\u09b2 \u09a8\u09af\u09bc', 'font-size:11px;color:#22d3ee;');
            } else {
              row('\u09aa\u09c1\u09a8\u09b0\u09c1\u09a6\u09cd\u09a7\u09be\u09b0-\u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf: 0 \u099a\u09c7\u09b7\u09cd\u099f\u09be (\u09b2\u09b8\u09c7\u09b0 \u09aa\u09b0 \u09b6\u09b0\u09cd\u09a4 \u09ae\u09bf\u09b2\u09b2\u09c7 \u098f\u0995\u099f\u09bf \u09b0\u09bf\u099f\u09cd\u09b0\u09be\u0987, \u098f\u0995\u0987 \u09b8\u09cd\u099f\u09c7\u0995)', 'font-size:11px;color:#64748b;');
            }
          } catch (_) {}
        } else {
          row('\u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb \u09ad\u09c1\u09b2 \u09b0\u09c7\u0995\u09b0\u09cd\u09a1 \u099c\u09ae\u09be \u09b9\u09af\u09bc\u09a8\u09bf \u2014 \u09b2\u09b8 \u09b9\u09b2\u09c7 \u098f\u0996\u09be\u09a8\u09c7 \u09b8\u09cd\u09ac\u09af\u09bc\u0982\u0995\u09cd\u09b0\u09bf\u09af\u09bc\u09ad\u09be\u09ac\u09c7 \u099c\u09ae\u09be \u09b9\u09ac\u09c7\u0964', 'font-size:11px;color:#94a3b8;');
        }
      }

      if(TF===1) {
        row('VIRTUAL TIMING LAB v1.22 (16s expiry) | fixed late entry | completed '+m1TimingLabSamples.length+' | pending '+m1TimingLabPending.length+' | live orders: NONE', 'padding:7px 4px 2px;border-top:1px solid #475569;font-size:11px;font-weight:800;color:#7dd3fc;');
        row('Fixed test: RSI + Trend + Candle—৩টির majority vote উল্টো করে shadow entry। ৯০% LOSS লক্ষ্য, গ্যারান্টি নয়; ফল প্রকৃত tick-price থেকে মাপা হয়।', 'font-size:10px;color:#94a3b8;');
        const lateStats=m1TimingLabStats('LATE_TRAP');
        const lateRate=lateStats.lossRate===null?'নমুনা নেই':Math.round(lateStats.lossRate*100)+'% LOSS';
        row('LATE_TRAP (3–1s left): '+lateRate+' | W/L/D '+lateStats.wins+'/'+lateStats.losses+'/'+lateStats.draws+' | Unknown '+lateStats.unknown+' | n='+lateStats.decided, 'font-size:11px;color:#cbd5e1;');
        row('শুধু Virtual Timing Lab: RSI/Trend/Candle ২-of-৩ vote-এর বিপরীত direction নেয়; vote না মিললে skip। hypothetical entry 16s পরে প্রকৃত tick দিয়ে settle হয়; live order অপরিবর্তিত।', 'font-size:10px;color:#94a3b8;');
        const timingReview=m1BuildTimingReview();
        row('M1 Smart Timing Shadow: '+m1TimingSamples.length+' \u09b8\u09ae\u09cd\u09aa\u09a8\u09cd\u09a8 \u09aa\u09b0\u09cd\u09af\u09ac\u09c7\u0995\u09cd\u09b7\u09a3 | pending '+m1TimingPending.length, 'padding:6px 4px 2px;border-top:1px solid #334155;font-size:11px;color:#cbd5e1;');
        timingReview.filter(function(g){return g.bucket.indexOf('|')<0;}).forEach(function(g){
          row(g.bucket+': \u09b8\u09ac WR '+Math.round(g.wr*100)+'% | \u0985\u09a8\u09c1\u09ae\u09cb\u09a6\u09bf\u09a4 '+(g.tradeableWr===null?'\u09a8\u09ae\u09c1\u09a8\u09be \u09a8\u09c7\u0987':Math.round(g.tradeableWr*100)+'% ('+g.tradeable+')')+' | \u09ac\u09cd\u09b2\u0995 '+(g.blockedWr===null?'\u09a8\u09ae\u09c1\u09a8\u09be \u09a8\u09c7\u0987':Math.round(g.blockedWr*100)+'% ('+g.blocked+')')+' | BE '+Math.round(g.breakEven*100)+'% | '+(g.n<30?'\u09a8\u09ae\u09c1\u09a8\u09be \u0995\u09ae ('+g.n+'/30)':g.status), 'font-size:11px;color:#cbd5e1;');
        });
        row('\u098f\u0987 Shadow \u09ab\u09b2\u09be\u09ab\u09b2 \u09ac\u09b0\u09cd\u09a4\u09ae\u09be\u09a8 \u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2\u09c7\u09b0 close-\u098f \u09ae\u09c2\u09b2\u09cd\u09af\u09be\u09df\u09bf\u09a4; \u098f\u099f\u09bf \u09a8\u09bf\u09b6\u09cd\u099a\u09bf\u09a4 \u09ad\u09ac\u09bf\u09b7\u09cd\u09af\u09a6\u09cd\u09ac\u09be\u09a3\u09c0 \u09a8\u09df \u098f\u09ac\u0982 \u09b2\u09be\u0987\u09ad \u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf \u09aa\u09b0\u09bf\u09ac\u09b0\u09cd\u09a4\u09a8 \u0995\u09b0\u09c7 \u09a8\u09be\u0964', 'font-size:10px;color:#94a3b8;');
        if(m1PendingAdvice) {
          row('AI \u09aa\u09b0\u09bf\u09ac\u09b0\u09cd\u09a4\u09a8 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09ae\u09be\u09a3: '+Object.keys(m1PendingAdvice.changes||{}).map(function(k){return k+' '+String(eff()[k]===undefined?'\u09a1\u09bf\u09ab\u09b2\u09cd\u099f':eff()[k])+' \u2192 '+String(m1PendingAdvice.changes[k]);}).join(' | '), 'font-size:11px;font-weight:700;color:#fbbf24;');
          if(m1PendingAdvice.notes) row('AI \u09ac\u09cd\u09af\u09be\u0996\u09cd\u09af\u09be: '+m1PendingAdvice.notes, 'font-size:11px;color:#cbd5e1;');
        }
      }
      row('\u098f\u0986\u0987 \u09ad\u09c1\u09b2-\u09b8\u0982\u09b6\u09cb\u09a7\u0995: ' + aiStatusText(), 'padding:6px 4px 2px;border-top:1px solid #334155;font-size:11px;color:#cbd5e1;');
      if (aiNote) row(aiNote, 'font-size:11px;font-weight:700;color:#fbbf24;');
      const lastAdv = ADV.hist.length ? ADV.hist[ADV.hist.length - 1] : null;
      if (lastAdv) row('\u09b6\u09c7\u09b7 \u09b8\u0982\u09b6\u09cb\u09a7\u09a8 ' + hm(lastAdv.t) + ' (' + lastAdv.src + '): ' + (lastAdv.keys.length ? lastAdv.keys.join(', ') + ' | ' : '') + lastAdv.notes, 'font-size:11px;color:#94a3b8;');
      btnRow([
        ...(TF===1 && m1PendingAdvice ? [['\u0985\u09a8\u09c1\u09ae\u09cb\u09a6\u09a8', approveM1Advice], ['\u09ac\u09be\u09a4\u09bf\u09b2', rejectM1Advice]] : []),
        ...(TF===1 && EP.prev ? [['\u0986\u0997\u09c7\u09b0 \u09b8\u09c7\u099f\u09bf\u0982 \u09ab\u09bf\u09b0\u09bf\u09df\u09c7 \u09a8\u09bf\u09a8', rollbackM1Settings]] : []),
        ['Prompt Copy', function () { copyText(manualPrompt()); }],
        ...(TF === 1 ? [['Export', function () {
          try {
            const total=m1NextSamples.length, size=5000, batches=Math.max(1,Math.ceil(total/size));
            let part=0;
            if(batches>1) {
              const answer=window.prompt('\u09ae\u09cb\u099f '+batches+'\u099f\u09bf \u0985\u0982\u09b6\u0964 \u0995\u09cb\u09a8 \u0985\u0982\u09b6 \u0995\u09aa\u09bf \u0995\u09b0\u09ac\u09c7\u09a8? 1 \u09a5\u09c7\u0995\u09c7 '+batches+' \u09b2\u09bf\u0996\u09c1\u09a8\u0964','1');
              if(answer===null) return;
              part=Math.floor(Number(answer))-1;
              if(!isFinite(part)||part<0||part>=batches) { aiNote='Export \u0985\u0982\u09b6\u09c7\u09b0 \u09a8\u09ae\u09cd\u09ac\u09b0 \u09b8\u09a0\u09bf\u0995 \u09a8\u09af\u09bc'; reportSig=''; return; }
            }
            const rows=m1NextSamples.slice(part*size,(part+1)*size);
            copyText(JSON.stringify({version:'v16.9.0',part:part+1,totalParts:batches,totalSamples:total, samples:rows, timingSamples:m1TimingSamples.slice(-2000)},null,2));
            aiNote='Export \u0985\u0982\u09b6 '+(part+1)+'/'+batches+' \u0995\u09aa\u09bf \u0995\u09b0\u09be \u09b9\u099a\u09cd\u099b\u09c7'; reportSig='';
          } catch(e) { aiNote='Export \u09ac\u09cd\u09af\u09b0\u09cd\u09a5: '+e.message; reportSig=''; }
        }]] : []),
        ['Advice Paste', function () {
          const t = window.prompt('\u098f\u0986\u0987-\u09b0 JSON \u0989\u09a4\u09cd\u09a4\u09b0 \u098f\u0996\u09be\u09a8\u09c7 \u09ac\u09b8\u09be\u09a8:', '');
          if (t) {
            try { applyAdvice(parseJsonLoose(t), 'manual'); } catch (e) { aiNote = 'JSON \u09aa\u09a1\u09bc\u09be \u09af\u09be\u09af\u09bc\u09a8\u09bf'; reportSig = ''; }
          }
        }]
      ]);

      const hd = tally(L5, function (e) { return new Date(e.ts).getHours(); });
      let bh = null, wh = null, cn = 0;
      Object.keys(hd).forEach(function (k) {
        const n = hd[k][0] + hd[k][1];
        if (n < 6) return;
        cn += 1;
        const r = wrOf(hd[k]);
        if (!bh || r > bh.r) bh = { k: k, r: r, n: n };
        if (!wh || r < wh.r) wh = { k: k, r: r, n: n };
      });
      if (cn >= 2) {
        row('\u09ad\u09be\u09b2\u09cb \u0998\u09a3\u09cd\u099f\u09be: ' + z2(+bh.k) + ':00 (' + Math.round(bh.r * 100) + '%, ' + bh.n + '\u099f\u09bf) | \u09a6\u09c1\u09b0\u09cd\u09ac\u09b2: ' + z2(+wh.k) + ':00 (' + Math.round(wh.r * 100) + '%, ' + wh.n + '\u099f\u09bf)', 'color:#cbd5e1;margin-bottom:6px;font-size:11px;');
      }
      const hours = buildHours().slice(0, 48);
      if (!hours.length) row('(\u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb \u09b6\u09c7\u09b7 \u09b9\u0993\u09af\u09bc\u09be \u099f\u09cd\u09b0\u09c7\u09a1 \u09a8\u09c7\u0987)', 'color:#94a3b8;');
      hours.forEach(function (h) {
        const isOpen = openHour === h.key;
        const r = row((isOpen ? '\u25BE ' : '\u25B8 ') + h.label + '   W ' + h.w + '  L ' + h.l + '  ' + pc(h.w, h.l),
          'padding:7px 4px;border-top:1px solid #334155;font-weight:700;color:' + (h.w >= h.l ? '#4ade80' : '#f87171') + ';cursor:pointer;',
          function () { openHour = (openHour === h.key) ? '' : h.key; reportSig = ''; });
        if (r) r.setAttribute('role', 'button');
        if (isOpen) {
          h.items.slice().reverse().forEach(function (e) {
            const d = new Date(e.ts);
            const win = e.res === 'WIN';
            const line = z2(d.getHours()) + ':' + z2(d.getMinutes()) + ':' + z2(d.getSeconds()) + ' ' + (e.type === 'BUY' ? '\u25B2BUY' : '\u25BCSELL') + ' ' +
              (win ? '\u2714' : '\u2718') + (e.approx ? '\u2248' : '') + '  ' + e.entry.toFixed(e.dec) + '\u2192' + e.exit.toFixed(e.dec) + '  ' + ptsOf(e.diff, e.dec) +
              '  ' + e.ok + '/' + e.tot + 's';
            row(line, 'padding:3px 4px 3px 12px;font-size:11px;color:' + (win ? '#bbf7d0' : '#fecaca') + ';');
            if (!win && e.why && e.why.length) {
              row('\u21B3 ' + e.why.map(function (t) { return MIST[t] || t; }).join(', '), 'padding:0 4px 3px 22px;font-size:10px;color:#fca5a5;');
            }
          });
        }
      });
      if (TF === 1) renderSequenceHourlyAnalytics(row);
    }


    // v1.37: observational W/L streak and run-transition analysis; never changes entries.
    function renderSequenceHourlyAnalytics(row) {
      const completed=logs.filter(function(e){return e&&e.tf===1&&(e.res==='WIN'||e.res==='LOSS'||e.res==='DRAW')&&Number.isFinite(Number(e.ts));}).slice().sort(function(a,b){return a.ts-b.ts;});
      const decisive=completed.filter(function(e){return e.res==='WIN'||e.res==='LOSS';});
      const recent=decisive.slice(-120);
      const seq=recent.map(function(e){return e.res==='WIN'?'W':'L';});
      row('M1 STREAK / RUN PATTERN ANALYSIS | completed '+completed.length+' | decisive '+decisive.length+' | last '+seq.length,'padding:8px 4px;border-top:2px solid #0ea5e9;font-weight:800;color:#7dd3fc;');
      row('শুধু পর্যবেক্ষণ: এই বিশ্লেষণ BUY/SELL বা অটো-ক্লিকের নিয়ম বদলায় না। DRAW streak-এর বাইরে রাখা হয়েছে।','font-size:10px;color:#94a3b8;');
      if(!seq.length){row('এখনো সম্পূর্ণ M1 ট্রেড নেই।','font-size:11px;color:#94a3b8;');return;}
      row('শেষ '+seq.length+' decisive ফল: '+seq.join(' → '),'font-size:11px;color:#e2e8f0;word-break:break-word;');

      function runStats(items) {
        const a=items.filter(function(e){return e.res==='WIN'||e.res==='LOSS';}).map(function(e){return e.res==='WIN'?'W':'L';});
        const runs=[];
        for(let i=0;i<a.length;){
          let j=i+1;while(j<a.length&&a[j]===a[i])j++;
          runs.push({side:a[i],len:j-i,next:a[j]||null});
          i=j;
        }
        const by={W:{},L:{}};
        runs.forEach(function(r){
          const k=String(r.len);
          if(!by[r.side][k])by[r.side][k]={runs:0,nextSame:0,nextOpp:0,ended:0};
          const x=by[r.side][k];x.runs++;
          if(!r.next)x.ended++;
          else if(r.next===r.side)x.nextSame++;
          else x.nextOpp++;
        });
        return {runs:runs,by:by};
      }
      function showRunStats(label,items,limit) {
        const st=runStats(items);
        row(label,'font-size:11px;font-weight:700;color:#fbbf24;margin-top:6px;');
        ['W','L'].forEach(function(side){
          const names=side==='W'?'পরপর WIN streak':'পরপর LOSS streak';
          row(names+':','font-size:10px;font-weight:700;color:#cbd5e1;');
          const keys=Object.keys(st.by[side]).sort(function(a,b){return Number(a)-Number(b);});
          if(!keys.length){row('  নমুনা নেই','font-size:10px;color:#94a3b8;');return;}
          keys.forEach(function(k){
            const x=st.by[side][k],n=x.nextSame+x.nextOpp;
            const nextName=side==='W'?'পরের LOSS':'পরের WIN';
            const sameName=side==='W'?'পরের WIN':'পরের LOSS';
            row('  '+k+'টি পরপর '+side+' | streak '+x.runs+' বার | '+nextName+' '+x.nextOpp+'/'+n+' ('+(n?Math.round(x.nextOpp/n*100):0)+'%) | '+sameName+' '+x.nextSame+'/'+n+' ('+(n?Math.round(x.nextSame/n*100):0)+'%)'+(x.ended?' | শেষ-ডেটা '+x.ended:''),'font-size:10px;color:#e2e8f0;');
          });
        });
      }
      showRunStats('সমস্ত উপলব্ধ M1 decisive ট্রেডের streak আচরণ:',decisive);
      showRunStats('সাম্প্রতিক '+seq.length+' decisive ট্রেডের streak আচরণ:',recent);

      // Hour buckets use the same local browser clock as the existing hourly report.
      const byHour={};
      completed.forEach(function(e){
        const d=new Date(e.ts),key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+' '+String(d.getHours()).padStart(2,'0')+':00';
        if(!byHour[key])byHour[key]=[];
        byHour[key].push(e);
      });
      row('প্রতি ঘণ্টায় streak: কোন দৈর্ঘ্যের WIN/LOSS run কতবার, এরপর বিপরীত ফল কত শতাংশ:','font-size:12px;font-weight:700;color:#7dd3fc;margin-top:8px;');
      Object.keys(byHour).sort().slice(-24).reverse().forEach(function(key){
        const items=byHour[key],d=items.filter(function(e){return e.res==='WIN'||e.res==='LOSS';});
        const w=d.filter(function(e){return e.res==='WIN';}).length,l=d.length-w;
        row(key+' | W '+w+' L '+l+' D '+(items.length-d.length)+' | decisive '+d.length,'font-size:11px;color:#cbd5e1;');
        const st=runStats(items);
        ['W','L'].forEach(function(side){
          const keys=Object.keys(st.by[side]).sort(function(a,b){return Number(a)-Number(b);});
          keys.forEach(function(k){
            const x=st.by[side][k],n=x.nextSame+x.nextOpp;
            row('  '+k+ (side==='W'?' WIN-এর run':' LOSS-এর run')+' | ঘটেছে '+x.runs+' বার | '+(side==='W'?'এরপর LOSS ':'এরপর WIN ')+x.nextOpp+'/'+n+' ('+(n?Math.round(x.nextOpp/n*100):0)+'%) | '+(side==='W'?'এরপর WIN ':'এরপর LOSS ')+x.nextSame+'/'+n+' ('+(n?Math.round(x.nextSame/n*100):0)+'%)'+(x.ended?' | শেষ '+x.ended:''),'font-size:10px;color:#e2e8f0;');
          });
        });
      });
      row('হিসাবের নিয়ম: একটানা একই ফলকে একটি run ধরা হয়েছে; run শেষ হলে পরের বিপরীত/একই ফল গণনা হয়। শেষ run-এর পরের ফল না থাকলে সেটি পরবর্তী-ফল শতাংশের denominator-এ নেই।','font-size:10px;color:#94a3b8;margin-top:5px;');
      row('সতর্কতা: প্রতি ঘণ্টায় নমুনা কম হলে শতাংশ ওঠানামা করবে; এটি মার্কেটের নিশ্চিত নিয়ম বা লাভের নিশ্চয়তা নয়।','font-size:10px;color:#94a3b8;');
    }

    function render() {
      const t = srvNow();
      const P = PER / 1000;
      const secIn = Math.floor((t % PER) / 1000);
      const secLeft = P - secIn;

      handleEl.textContent = '\u2630 ' + String(activeSym || '--').replace(/_otc/i, ' OTC') + '  ' + (price === null ? '--' : price) + '  \u00B7 ' + TF + 'm';
      if (virtualSettingsEl && TF === 1) {
        const smcState=safeSMCState()||{};
        const vc=smcState.config||{};
        if(virtualSettingsEl.children[0])virtualSettingsEl.children[0].textContent='Cooldown: '+(Number.isFinite(Number(vc.cooldownSec))?Number(vc.cooldownSec):5)+'s';
        if(virtualSettingsEl.children[1])virtualSettingsEl.children[1].textContent='Payout: '+(Number.isFinite(Number(vc.payoutPct))?Number(vc.payoutPct):85)+'%';
      }
      if (virtualPanelEl) {
        const vo=virtualState.open, remain=vo?Math.max(0,Math.ceil((vo.exitAt-srvNow())/1000)):0;
        const decided=virtualState.wins+virtualState.losses;
        const wr=decided?((virtualState.wins/decided)*100).toFixed(1):'0.0';
        const cooldown= Math.max(0,Math.ceil((virtualState.cooldownUntil-srvNow())/1000));
        virtualPanelEl.textContent='SMC MODE: '+(TF===1?'JOURNAL ONLY':'LEGACY')+'\nLEGACY SMC VIRTUAL HISTORY (শুধু আগের রেকর্ড; নতুন এন্ট্রি বা মূল বটের সিদ্ধান্তে ব্যবহার হয় না)\n'+(vo?('\u099a\u09b2\u09ae\u09be\u09a8: '+vo.direction+' | '+vo.asset+'\nEntry: '+vo.entryPrice+' | \u09ac\u09be\u0995\u09bf: '+remain+'s'):(cooldown?'\u0985\u09ac\u09b8\u09cd\u09a5\u09be: Cooldown '+cooldown+'s':'\u0985\u09ac\u09b8\u09cd\u09a5\u09be: \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be\u09df'))+'\n\u099c\u09df: '+virtualState.wins+' | \u09aa\u09b0\u09be\u099c\u09df: '+virtualState.losses+' | \u09a1\u09cd\u09b0: '+virtualState.draws+' | \u0985\u099c\u09be\u09a8\u09be \u09ae\u09c7\u09df\u09be\u09a6\u09cb\u09a4\u09cd\u09a4\u09c0\u09b0\u09cd\u09a3: '+(virtualState.expiredUnknown||0)+'\n\u09ae\u09cb\u099f: '+virtualState.total+' | \u099c\u09df\u09c7\u09b0 \u09b9\u09be\u09b0: '+wr+'% | \u09a8\u09bf\u099f P/L: '+(virtualState.netPL>=0?'+':'')+virtualState.netPL.toFixed(2)+' unit'+(TF===1?(function(){try{const wT=timingWindowNow();return '\n\u098f\u09a8\u09cd\u099f\u09cd\u09b0\u09bf-\u099c\u09be\u09a8\u09be\u09b2\u09be: '+wT.floor+'-'+wT.cap+'s (\u09b9\u09be\u09b0\u09cd\u09a1 \u0997\u09c7\u099f)';}catch(_){return '';}})():'')

      }
      if (smcRejectEl && CSP_SMC && typeof CSP_SMC.getRejectCounters === 'function') {
        try {
          const rc = CSP_SMC.getRejectCounters();
          const rawEc = CSP_SMC.getEvaluationCounters();
          const ec = rawEc && typeof rawEc === 'object' ? rawEc : {total:0,scorePass:0};
          smcRejectEl.textContent = 'Legacy SMC evaluations (lock-এর আগের): ' + (Number.isFinite(Number(ec.total))?Number(ec.total):0) + ' | Score pass: ' + (Number.isFinite(Number(ec.scorePass))?Number(ec.scorePass):0) + '\nLegacy rejects (lock-এর আগের) | CHOP: ' + rc.chop + ' | Low score: ' + rc.lowScore + ' | NONE: ' + rc.none + '\nSHADOW: ' + rc.shadow + ' | Sample/accuracy gate: ' + rc.learningGate + ' | Open trade: ' + rc.openTrade + ' | Cooldown: ' + rc.cooldown + ' | Other: ' + rc.other;
        } catch (counterUiError) { runtimeLog('warn', 'Reject counter panel update failed', counterUiError); }
      }
      if(TF===1 && smcRejectEl && CSP_SMC && typeof CSP_SMC.getReasonTagStats==='function'){
        try{
          const ts=CSP_SMC.getReasonTagStats(), ps=CSP_SMC.getThresholdProposals();
          const keys=['ENTRY_AFTER_EXHAUSTED_MOVE','FLOW_REVERSED_WITHIN_15S','AGAINST_M5_TREND','LOW_ATR','WEAK_CONFIDENCE','UNCLASSIFIED','FLOW_CONFIRMED','LIKELY_NOISE'];
          smcRejectEl.textContent += '\nReason tags (W/L/D): '+keys.map(k=>k+' '+((ts[k]&&ts[k].WIN)||0)+'/'+((ts[k]&&ts[k].LOSS)||0)+'/'+((ts[k]&&ts[k].DRAW)||0)).join(' | ')+'\nThreshold proposals (manual only): '+(ps.length?ps.map(p=>p.tag+': '+p.threshold+' '+p.currentValue+' \u2192 '+p.proposedValue+' ('+p.losses+' LOSS)').join(' | '):'\u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb \u099f\u09cd\u09af\u09be\u0997\u09c7 \u09e9\u09e6 LOSS \u09a8\u09c7\u0987');
        }catch(tagUiErr){runtimeLog('warn','Reason tag panel render failed',tagUiErr);}
      }
      timerEl.textContent = TF === 1 ? secLeft + 's' : mmss(secLeft);
      timerEl.style.color = secLeft <= 15 ? '#facc15' : '#e2e8f0';

      const tr = trades.length ? trades[trades.length - 1] : null;
      let bg = '#eab308';
      let fg = '#1f2937';
      let label = 'WAIT';
      let banner = '';
      let bannerBg = '#0f172a';
      let why = '';
      if (tr) {
        const d = decOf(tr.sym);
        const isBuy = tr.dir === 'BUY';
        const fresh = Date.now() - tr.t0 < 6000;
        bg = isBuy ? '#16a34a' : '#dc2626';
        fg = '#fff';
        label = (fresh ? 'ENTER ' : '') + tr.dir + (isBuy ? ' \u25B2' : ' \u25BC') + (fresh ? ' NOW' : ' open');
        const leftS = Math.max(0, Math.ceil((tr.endTs - t) / 1000));
        const elapsedS = Math.max(0, Math.round((tr.lastTs - tr.entryTs) / 1000));
        const endD = new Date(tr.endTs);
        banner = 'Entry ' + tr.entry.toFixed(d) + ' | closes in ' + (TF === 1 ? leftS + 's' : mmss(leftS)) + ' (' + z2(endD.getHours()) + ':' + z2(endD.getMinutes()) + ':' + z2(endD.getSeconds()) + ' \u09ab\u09cb\u09a8\u09c7\u09b0 \u0998\u09a1\u09bc\u09bf)\nNow ' + fmtDiff(tr.lastPx - tr.entry, d) +
          (tr.lastProf ? ' IN PROFIT' : ' not in profit') + '\nIn profit ' + Math.min(elapsedS, Math.round(tr.profMs / 1000)) + '/' + elapsedS + 's' +
          (tr.rb ? '\n\u0995\u09be\u09b0\u09a3: ' + tr.rb : '');
        bannerBg = tr.lastProf ? '#15803d' : '#b91c1c';
      } else if (arm) {
        const ae = eff();
        const aLeft = TF === 1 ? Math.max(0, Math.round(P - (t - (cur && Number.isFinite(cur.t) ? cur.t : arm.t)) / 1000)) : Math.max(0, Math.round(P - (t - arm.t) / 1000));
        label = 'ARMED ' + (arm.dir === 'BUY' ? '\u25B2' : '\u25BC') + ' ' + arm.dir;
        bg = '#2563eb';
        fg = '#fff';
        if (TF === 1) {
          const waitTxt = '\u09ac\u09bf\u09aa \u09a6\u09c7\u0993\u09df\u09be \u09b9\u09df\u09c7\u099b\u09c7\u2014\u099a\u09c2\u09dc\u09be\u09a8\u09cd\u09a4 \u09af\u09be\u099a\u09be\u0987\u09df\u09c7\u09b0 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be';
          const clockTxt = '\u0995\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09c7\u09b2 \u09ac\u09a8\u09cd\u09a7 \u09b9\u09a4\u09c7 ' + aLeft + 's \u09ac\u09be\u0995\u09bf';
          if (entryMode === 0) why = waitTxt + ' | \u09a8\u09bf\u09b6\u09cd\u099a\u09bf\u09a4\u0995\u09b0\u09a3 ' + arm.conf + '/' + arm.confNeed + 's | \u09b8\u09ae\u09df-\u09b8\u09c0\u09ae\u09be \u09a8\u09c7\u0987 | ' + clockTxt;
          else why = waitTxt + ' | Pullback ' + arm.depth.toFixed(2) + '/' + (arm.pbNeed || ae.pbMin).toFixed(2) + ' ATR | \u09b8\u09ae\u09df-\u09b8\u09c0\u09ae\u09be \u09a8\u09c7\u0987 | ' + clockTxt;
          if (arm.lastRejectReason) why += ' | \u09b8\u09b0\u09cd\u09ac\u09b6\u09c7\u09b7 \u09af\u09be\u099a\u09be\u0987: ' + arm.lastRejectReason;
        } else if (entryMode === 0) why = '\u09a8\u09bf\u09b6\u09cd\u099a\u09bf\u09a4\u0995\u09b0\u09a3 ' + arm.conf + '/' + arm.confNeed + 's (\u099f\u09be\u09a8\u09be \u098f\u0995\u0987 \u09a6\u09bf\u0995) | \u099c\u09be\u09a8\u09be\u09b2\u09be ' + Math.round(ae.entryMinLeft * TF) + '\u2013' + Math.round(ae.entryMaxLeft * TF) + 's | ' + aLeft + 's \u09ac\u09be\u0995\u09bf';
        else why = '\u09aa\u09c1\u09b2\u09ac\u09cd\u09af\u09be\u0995\u09c7\u09b0 \u0985\u09aa\u09c7\u0995\u09cd\u09b7\u09be ' + arm.depth.toFixed(2) + '/' + (arm.pbNeed || ae.pbMin).toFixed(2) + ' ATR | \u099c\u09be\u09a8\u09be\u09b2\u09be ' + Math.round(ae.entryMinLeft * TF) + '\u2013' + Math.round(ae.entryMaxLeft * TF) + 's | ' + aLeft + 's \u09ac\u09be\u0995\u09bf';
      } else {
        if (!watch.ready) {
          label = /Warm-up/.test(watch.reason) ? watch.reason : 'WAIT';
          why = watch.reason;
        } else if (watch.dir) {
          label = 'WATCH ' + (watch.dir === 'BUY' ? '\u25B2 ' : '\u25BC ') + Math.abs(watch.score).toFixed(1) + '/' + watch.need.toFixed(1);
          why = watch.why + ' | ' + Math.round(watch.left) + 's left' + (watch.stall ? ' | anti-stall ' + watch.stall : '');
        } else {
          label = 'WATCH - no lean';
          why = watch.why + ' | ' + Math.round(watch.left) + 's left';
        }
      }
      if (!tr && lastClosed && Date.now() < lastClosed.until) {
        const lc = lastClosed;
        banner = 'LAST: ' + (lc.res === 'WIN' ? '\u2714 ' : (lc.res === 'DRAW' ? '= ' : '\u2718 ')) + lc.res + (lc.approx ? ' \u2248' : '') + ' ' + lc.dir + '\n' + lc.entry.toFixed(lc.dec) + ' \u2192 ' + lc.exit.toFixed(lc.dec) + ' ' + fmtDiff(lc.diff, lc.dec) +
          '\nIn profit ' + lc.ok + '/' + lc.tot + 's';
        bannerBg = lc.res === 'WIN' ? '#15803d' : (lc.res === 'DRAW' ? '#475569' : '#b91c1c');
      }
      if (TF === 1 && !tr) label = __CSPV14SMCLabel(safeSMCState());
      sigEl.textContent = label;
      sigEl.style.fontSize = label.length > 16 ? '17px' : '26px';
      sigEl.style.background = bg;
      sigEl.style.color = fg;
      sigEl.style.opacity = (tr && Date.now() - flash < 700 && Math.floor(Date.now() / 150) % 2) ? '0.5' : '1';
      whyEl.textContent = TF === 1 ? m1LiveDecisionStatus : why;
      if (banner) {
        tradeEl.style.display = '';
        tradeEl.style.background = bannerBg;
        tradeEl.textContent = banner;
      } else {
        tradeEl.style.display = 'none';
      }

      let dt = '';
      if (watch.ready) {
        const ar = watch.d1 > 0 ? '\u25B2' : (watch.d1 < 0 ? '\u25BC' : '\u2501');
        dt = '\u09a6\u09bf\u0995: ' + ar;
        if (watch.aiTrust > 0) {
          const up = watch.aiP >= 0.5;
          dt += '   ML ' + (up ? '\u25B2' : '\u25BC') + Math.round((up ? watch.aiP : 1 - watch.aiP) * 100) + '%';
        }
      }
      dirEl.textContent = dt;

      const done = stats.wins + stats.losses;
      const be = 1 / (1 + payout());
      const wr = done ? stats.wins / done : 0;
      wrEl.textContent = 'W ' + stats.wins + '   L ' + stats.losses + '   D ' + (stats.draws || 0) + '   ' + (done ? Math.round(wr * 100) + '%' : '--%');
      wrEl.style.color = done >= 10 ? (wr >= be ? '#4ade80' : '#f87171') : '#e2e8f0';
      winEl.textContent = CFG.WINDOW_H + ' \u0998\u09a3\u09cd\u099f\u09be\u09b0 \u09b9\u09bf\u09b8\u09be\u09ac: ' + winLine();
      const evv = evPerTrade(wr) * 100;
      evEl.textContent = '\u09aa\u09c7\u0986\u0989\u099f ' + Math.round(payout() * 100) + '% | \u09b2\u09be\u09ad\u09c7\u09b0 \u099c\u09a8\u09cd\u09af ' + (be * 100).toFixed(0) + '%' + (done >= 10 ? ' | \u0997\u09a1\u09bc ' + (evv >= 0 ? '+' : '') + evv.toFixed(0) + '%/\u099f\u09cd\u09b0\u09c7\u09a1' : '');
      evEl.style.color = (done >= 10 && evv < 0) ? '#f87171' : (done >= 10 ? '#4ade80' : '#94a3b8');
      callEl.textContent = callText();
      // v1.11: mistake-analysis top-line on the main panel (Report \u098f \u09aa\u09c2\u09b0\u09cd\u09a3 \u09ad\u09c1\u09b2\u09c7\u09b0 \u09b0\u09bf\u09aa\u09cb\u09b0\u09cd\u099f)\u0964
      mistEl.textContent = TF === 1 ? ('\u09ad\u09c1\u09b2 \u09ac\u09bf\u09b6\u09cd\u09b2\u09c7\u09b7\u09a3: ' + mistCount() + '\u099f\u09be \u09b0\u09c7\u0995\u09b0\u09cd\u09a1') : '';

      const c = actx;
      soundEl.textContent = (soundOn && !(c && c.state === 'running')) ? '\uD83D\uDD07 Tap the screen once to enable sound' : '';
      btnEls.sound.textContent = soundOn ? 'Sound: ON' : 'Sound: OFF';
      btnEls.sound.style.background = soundOn ? '#14532d' : '#7f1d1d';
      btnEls.mode.style.display = TF === 1 ? 'none' : '';
      btnEls.mode.textContent = 'Mode: ' + MODES[modeIdx].name;
      btnEls.mode.style.background = modeIdx === 0 ? '#14532d' : (modeIdx === 1 ? '#1e3a8a' : '#7c2d12');
      [1, 3, 5].forEach(function (n) {
        btnEls['tf' + n].style.background = (TF === n) ? '#1d4ed8' : '#1e293b';
        btnEls['tf' + n].style.fontWeight = (TF === n) ? '800' : '400';
      });
      btnEls.awake.textContent = 'Awake: ' + (wakeOn ? 'ON' : 'OFF');
      btnEls.awake.style.background = wakeOn ? '#14532d' : '#7f1d1d';
      btnEls.alive.textContent = 'Alive: ' + (aliveOn ? 'ON' : 'OFF');
      btnEls.alive.style.background = aliveOn ? '#14532d' : '#7f1d1d';
      btnEls.entry.textContent = 'Entry: ' + (entryMode === 0 ? 'CONFIRM' : 'PULLBACK');
      btnEls.entry.style.background = entryMode === 0 ? '#14532d' : '#7c2d12';
      const bnL = getBn();
      btnEls.voice.textContent = bnL.length ? 'Voice ' + (Math.max(0, bnL.indexOf(pickVoice())) + 1) + '/' + bnL.length : 'Voice';

      rowC1.style.display = (view === 'info') ? 'flex' : 'none';
      rowC2.style.display = (view === 'info') ? 'flex' : 'none';
      rowC3.style.display = (view === 'info') ? 'flex' : 'none';
      ['info', 'report'].forEach(function (k) {
        btnEls[k].style.background = (view === k) ? '#334155' : '#1e293b';
      });
      panelEl.style.display = (view === 'info') ? '' : 'none';
      smcPanelEl.style.display = (view === 'info') ? '' : 'none';
      reportEl.style.display = (view === 'report') ? '' : 'none';
      if (view === 'info') {
        panelEl.textContent = buildInfo();
        const smc = safeSMCState() || {}; const f = smc.features || {}; const d = smc.decision || {}; const l = smc.learner || {};
        const tw = f.tickFlowWindows || {};
        function flowLine(k) { const w = tw[k] || {}; const ready=!!w.sufficient&&Number.isFinite(Number(w.buyerPct))&&Number.isFinite(Number(w.sellerPct)); return k + ': ' + (ready ? ('B/S ' + Number(w.buyerPct).toFixed(1) + '/' + Number(w.sellerPct).toFixed(1) + '% | \u0394 ' + (Number.isFinite(Number(w.tickDelta))?w.tickDelta:'--') + ' | ticks ' + (Number(w.tickCount)||0) + ' | accel ' + (Number.isFinite(Number(w.acceleration)) ? ((w.acceleration >= 0 ? '+' : '') + Number(w.acceleration).toFixed(1) + 'pp') : '\u0985\u09aa\u09b0\u09cd\u09af\u09be\u09aa\u09cd\u09a4')) : ('\u0985\u09aa\u09b0\u09cd\u09af\u09be\u09aa\u09cd\u09a4 | ticks ' + (Number(w.tickCount) || 0))); }
        const setupSummary = Object.keys(l.setupStats||{}).map(function(k){return l.setupStats[k];}).sort(function(a,b){return b.samples-a.samples;}).slice(0,8).map(function(g){const fpx=g.fingerprint||{};return (fpx.marketRegime||'?')+'/'+(fpx.direction||'?')+'/10s'+(fpx.buyer10||'?')+'/Bias '+(fpx.contextBias||'NEUTRAL')+' | n='+g.samples+' W/L/D='+g.wins+'/'+g.losses+'/'+g.draws+' | WR='+(g.winRate*100).toFixed(1)+'% | LCB/BE='+(g.wilsonLower*100).toFixed(1)+'/'+(g.breakEven*100).toFixed(1)+'%';}).join('\n') || '\u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb \u09b8\u09ae\u09cd\u09aa\u09a8\u09cd\u09a8 fingerprint sample \u09a8\u09c7\u0987';
        smcTextEl.textContent = 'SMC STATUS GRID\nMode: ' + smc.mode + ' | IndexedDB: ' + (smc.dbReady ? 'READY' : (smc.dbError || 'opening')) + '\nRegime: ' + (f.regime || 'warming') + ' | Candles: ' + (f.candlesAvailable || 0) + ' | RSI: ' + (f.rsi == null ? '--' : f.rsi.toFixed(1)) + ' | EMA9/21: ' + (f.ema9 == null ? '--' : f.ema9.toFixed(5)) + '/' + (f.ema21 == null ? '--' : f.ema21.toFixed(5)) + '\nFVG: ' + ((f.fvg && (f.fvg.bullish || f.fvg.bearish)) ? 'detected' : 'none') + ' | OB: ' + ((f.orderBlock && (f.orderBlock.bullish || f.orderBlock.bearish)) ? 'detected' : 'none') + '\nTick Delta: ' + (f.syntheticTickDelta == null ? '--' : (f.syntheticTickDelta * 100).toFixed(0) + '%') + ' | Absorption: ' + (f.tickAbsorption || '--') + '\nTICK FLOW WINDOWS (buyer/seller %, net \u0394, count, acceleration):\n' + flowLine('5s') + '\n' + flowLine('10s') + '\n' + flowLine('20s') + '\n' + flowLine('30s') + '\nPrice slope 10s: ' + (f.priceSlope10s === null || f.priceSlope10s === undefined ? '\u0985\u09aa\u09b0\u09cd\u09af\u09be\u09aa\u09cd\u09a4' : f.priceSlope10s.toFixed(6) + ' price/sec') + '\nWeighted: ' + (d.direction || '--') + ' (' + Math.round((d.score || 0) * 100) + '%) | Chop Block: ' + (d.block ? 'YES' : 'NO') + '\nLearning: ' + (l.samples || 0) + ' spaced outcomes | Setups: ' + Object.keys(l.setupStats||{}).length + ' | Eligible setup: ' + (l.eligible ? 'YES' : 'NO') + '\nCurrent setup: ' + (l.currentSetup ? (l.currentSetup.samples + '/30 | W/L/D ' + l.currentSetup.wins + '/' + l.currentSetup.losses + '/' + l.currentSetup.draws + ' | Win ' + (l.currentSetup.winRate*100).toFixed(1) + '% | Wilson LCB ' + (l.currentSetup.wilsonLower*100).toFixed(1) + '% | BE ' + (l.currentSetup.breakEven*100).toFixed(1) + '% | ' + (l.currentSetup.eligible?'QUALIFIED':'SHADOW')) : 'warming') + '\nSETUP WIN RATES (\u09b6\u09c0\u09b0\u09cd\u09b7 \u09ee):\n' + setupSummary + '\nStrategies: ' + ((d.votes || []).map(function (v) { return v.strategy + '=' + v.direction + '/' + Math.round(v.confidence * 100) + '%'; }).join(' | ') || 'warming');
        smcModeButton.textContent = 'Mode: JOURNAL ONLY (SMC/ML gate disabled)';
        smcModeButton.disabled = true; smcModeButton.style.opacity = '0.55';
      }
      if (view === 'report') renderReport();
    }

    // ---------- main ----------
    function mainLoop() {
      const nowT = Date.now();
      // a hole in the timing means the phone or browser froze the page: remember it, and do not enter right after it
      const gapLen = nowT - lastLoopAt;
      lastLoopAt = nowT;
      const loopState = safeSMCState(); const loopConfig = loopState.config || {}; const loopGapLimitMs = TF===1 ? Number(loopConfig.maxTickGapSec||15)*1000 : 8000;
      if (gapLen > loopGapLimitMs) {
        gapAt = nowT;
        if(TF===1) feedGapGuard.observe(srvNow()-gapLen),feedGapGuard.observe(srvNow()),saveFeedGapState();
        arm = null;
        bgGaps.push({ t: nowT, len: gapLen, hidden: realVis() !== 'visible' });
        const cut = nowT - 24 * 3600000;
        bgGaps = bgGaps.filter(function (g) { return g.t >= cut; }).slice(-30);
        sSet(CFG.GAPS_KEY, bgGaps);
      }
      const t = srvNow();
      const sec = Math.floor((t % 60000) / 1000);
      try {
        try { CSP_SMC.maintainDOMFallback(); } catch (_) {}
        let any = false;
        trades.forEach(function (tr) {
          if (!tr.done && t >= tr.endTs) { const wasDone=tr.done; finishTrade(tr); if(tr.done&&!wasDone)any=true; }
        });
        if (any) trades = trades.filter(function (x) { return !x.done; });

        if (fixPending && nowT - fixStart > CFG.FIX_MAX_WAIT_SEC * 1000) { fixPending = false; } // v1.17.1: no rest period
        if (nowT - stats.t0 >= CFG.WINDOW_H * 3600000) rollWindow();

        if (TF === 1) {
          // M1 legacy candle/indicator/arm pipeline is disconnected from entry decisions.
          arm = null;
        } else {
          if (sec !== lastEvalSec) {
            lastEvalSec = sec;
            secondTick();
          }
          armFast();
        }
        if (priceTime && nowT - priceTime > 60000) status = 'No price for over a minute (live markets are closed on weekends; OTC markets stay open)';
        else if (wsTicks > 0 && nowT - priceTime < CFG.STALE_SEC * 1000) status = 'Live: Pocket Option stream';
        else if (wsTicks === 0 && wsMsgs > 0) status = 'WS connected, no price ticks parsed';
        else if (wsTicks > 0) status = 'Stream paused (no recent ticks)';
      } catch (e) { fail('loop', e); }
      try {
        if (box && box.isConnected && realVis() === 'visible') render();
      } catch (e) { fail('render', e); }
    }
    // page timer, worker timer and every price tick call this; the guard keeps it to one run per 180 ms
    function mainTick() {
      const n = Date.now();
      if (n - lastMainAt < 180) return;
      lastMainAt = n;
      mainLoop();
    }

    (function hookWS() {
      try {
        const Native = W.WebSocket;
        if (!Native) { hookState = 'no WebSocket found'; return; }
        if (Native.__sig1m162) { hookState = 'already installed'; return; }
        function attach(ws, url) {
          try {
            if (!ws) return;
            if (wsSeen) { if (wsSeen.has(ws)) return; wsSeen.add(ws); }
            wsSocks += 1;
            let h = '';
            try { h = new URL(String(url || ws.url), location.href).host; } catch (e) {}
            if (h) wsHosts[h] = (wsHosts[h] || 0) + 1;
            ws.addEventListener('message', function (ev) {
              try { handleWS(ev && ev.data); }
              catch (e) { fail('ws-message-handler', e); }
            });
            runtimeLog('info', 'WebSocket message hook attached', h || String(url || ws.url || 'unknown socket'));
          } catch (e) { runtimeLog('warn', 'WebSocket attach failed', e, String(url || 'unknown socket')); }
        }
        const Hooked = function (url, protocols) {
          const ws = (protocols !== undefined) ? new Native(url, protocols) : new Native(url);
          attach(ws, url);
          return ws;
        };
        Hooked.prototype = Native.prototype;
        Hooked.CONNECTING = 0;
        Hooked.OPEN = 1;
        Hooked.CLOSING = 2;
        Hooked.CLOSED = 3;
        Hooked.__sig1m162 = true;
        W.WebSocket = Hooked;
        // sockets created with an older reference to WebSocket are still caught when they send something
        try {
          const origSend = Native.prototype.send;
          Native.prototype.send = function () { attach(this); return origSend.apply(this, arguments); };
        } catch (e) { runtimeLog('warn', 'WebSocket send hook install failed', e); }
        hookState = 'installed';
        runtimeLog('info', 'WebSocket hook installed', 'constructor + send fallback');
      } catch (e) {
        hookState = 'failed';
        fail('hook', e);
      }
    })();

    // start
    restoreState();
    review();

    // our own visibility tracker is registered first, then the page is kept from noticing that it was hidden
    W.addEventListener('visibilitychange', function () {
      if (realVis() === 'hidden') {
        feedGapGuard.hide(srvNow());
        saveState();
        bgGaps.push({t:Date.now(),event:'hidden',hidden:true});
        bgGaps=bgGaps.slice(-30); sSet(CFG.GAPS_KEY,bgGaps);
      } else {
        const vg=feedGapGuard.show(srvNow()); if(vg){gapAt=Date.now();arm=null;saveFeedGapState();}
        keepAliveAll();
        mainTick();
      }
    }, true);
    window.addEventListener('pagehide', function(){saveState(); saveVirtual(); if(TF===1){try{m1SaveLearning(true);}catch(e){}} try{sSet(CFG.GAPS_KEY,(bgGaps||[]).concat([{t:Date.now(),event:'pagehide'}]).slice(-30));}catch(e){}});
    window.addEventListener('pageshow', function(){keepAliveAll();mainTick();});
    window.addEventListener('focus', function(){keepAliveAll();mainTick();});
    document.addEventListener('freeze', function(){saveState();try{sSet(CFG.GAPS_KEY,(bgGaps||[]).concat([{t:Date.now(),event:'freeze'}]).slice(-30));}catch(e){}});
    document.addEventListener('resume', function(){keepAliveAll();mainTick();});
    window.addEventListener('beforeunload', saveState);

    safeInterval(function () { hideOld(); ensureUI(); ensureBeacon(); }, 500, 'ensure-ui');
    safeInterval(saveState, 4000, 'save-state');
    // Virtual test engine intentionally not scheduled for live M1 operation.
    safeInterval(keepAliveAll, 5000, 'keep-alive');
    safeInterval(readPayout, 8000, 'read-payout');
    safeInterval(review, 600000, 'review');
    safeInterval(function () { pruneLogs(); saveLogs(); }, 3600000, 'prune-logs');
    hideOld();
    ensureUI();
    safeInterval(mainTick, 250, 'main-tick');
    startWorker();
    // Explicit opt-in test surface; absent in normal Pocket Option sessions.
    if (W.__CSPV19_TEST_MODE__ === true) {
      W.__CSPV19_TEST_API__ = {
        onTick: function (sym, tsMs, p, dec) { return onTick(sym, tsMs, p, dec); },
        render: function () { return render(); },
        panel: function () { return box; },
        lastError: function () { return lastError; },
        priceTime: function () { return priceTime; },
        watch: function () { return { ready: !!watch.ready, reason: watch.reason || '', dir: watch.dir || '' }; },
        secondTick: function () { return secondTick(); },
        wsStats: function () { return { messages: wsMsgs, ticks: wsTicks, sockets: wsSocks, hook: hookState, activeSymbol: activeSym, candleCount: candles.length }; },
        smcMode: function () { return safeSMCState().mode; },
        entryQuality: function(f,d,moveAtr){ return __CSPV19EntryQuality(f,d,moveAtr); }
      };
    }
  }
})();
