# CSP Multi-Bot Connector — Version registration and live adapter

This connector feeds the existing Pocket Option multi-bot panel. The panel accepts up to 20 **real publishers**. It does not invent a signal, analyse candles for another script, or execute an order.

## Your version list

Use these stable IDs as the starting inventory:

| Script label | Version | Suggested Bot ID |
|---|---:|---|
| CSP M1 SMC Integrated | 1.27.0 | `csp-m1-smc-v127` |
| CSP M1 SMC Integrated — Score Threshold 10 + Late Entry Lab | 1.24.0 | `csp-m1-smc-v124` |
| CSP M1 SMC Integrated | 1.23.0 | `csp-m1-smc-v123` |
| CSP M1 SMC Integrated — Virtual Timing Lab | 1.21.0 | `csp-m1-smc-v121` |
| CSP M1 SMC Integrated — Auto Entry | 1.18.0 | `csp-m1-smc-v118` |
| CSP M1 SMC Integrated — Continuous Entries | 1.17.1 | `csp-m1-smc-v1171` |
| CSP M1 SMC Integrated | 1.15.1 | `csp-m1-smc-v1151` |

These are **registration identities only**. A row appears as a live bot only after that exact script is enabled on the same Pocket Option page and its adapter publishes real values.

## How to change a version later

- **Replace/update one bot:** keep its Bot ID unchanged and change `META.version` and (if needed) `META.name`. The same card is updated; it will not create a duplicate.
- **Compare two versions at the same time:** give each version a different Bot ID, such as `csp-m1-smc-v127` and `csp-m1-smc-v128`. Enable both scripts, each with its own adapter.
- Do not use the same Bot ID for two simultaneously running scripts: they will overwrite the same card.
- A version label alone does not load or run that version. Install/enable its actual userscript in Mises first.

## Adapter code

Place this block **inside the target userscript**, after its main variables/functions are available. Replace every `YOUR_...` expression with that script's actual variable or getter. Do not leave placeholder identifiers in a live script.

```js
(function cspMultiBotAdapter() {
  const W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  const BOT_ID = 'csp-m1-smc-v127'; // unique when running versions side-by-side
  const META = { name: 'CSP M1 SMC Integrated', version: '1.27.0' };

  function connect() {
    const bridge = W.__CSPBotBridge;
    if (!bridge || typeof bridge.register !== 'function' ||
        typeof bridge.publish !== 'function') return false;

    if (!bridge.register(BOT_ID, META)) return false;

    function publishOwnState() {
      // Map these to THIS script's real internal values:
      bridge.publish(BOT_ID, {
        decision: YOUR_DECISION,       // BUY / SELL / WAIT
        signal: YOUR_SIGNAL,
        analysis: YOUR_ANALYSIS_TEXT,
        candle: YOUR_CANDLE_SUMMARY,
        entry: YOUR_ENTRY_PRICE,
        wins: YOUR_WIN_COUNT,
        losses: YOUR_LOSS_COUNT,
        draws: YOUR_DRAW_COUNT,
        status: 'LIVE',
        version: META.version
      });
    }

    // Call publishOwnState() at the exact points where this bot updates
    // its signal/analysis and when a trade outcome is recorded.
    publishOwnState();
    return true;
  }

  let tries = 0;
  const timer = setInterval(function () {
    tries += 1;
    if (connect() || tries >= 60) clearInterval(timer);
  }, 1000);
})();
```

If your script has no public variables, add a small publisher call inside its own decision/result functions. The bridge cannot safely guess private variables in another userscript's closure.

## Dashboard behavior

- Up to 20 registered bots.
- Two compact columns on mobile; tap a bot header to expand its details.
- Hide/restore per bot.
- The details show ID, version, decision, signal, analysis, candle, entry, W/L/D, status and last update.
- A publisher that has not updated for more than 15 seconds is labelled `STALE`. This is a connection-age warning, not proof the strategy stopped.
- Only a successful `register()` plus real `publish()` creates a meaningful live card.

## Install / validate on Mises Browser Android

1. Keep the main CSP dashboard userscript enabled.
2. Enable one target bot userscript on the same Pocket Option tab.
3. Add that bot's mapped adapter and save the userscript.
4. Reload Pocket Option and check the card's ID, version and update age.
5. Repeat for the other versions, using unique IDs if comparing concurrently.
6. Validate in demo mode first. A dashboard signal is observational and does not prove an order was executed.

## Current integration status

The main dashboard bridge and card UI are committed. The seven version labels above have been recorded as the intended connector inventory, but their actual internal signal variables have **not** been mapped here because the seven complete userscript source files were not present in this repository path. Therefore this document does not claim that all seven are already live or fully connected.
