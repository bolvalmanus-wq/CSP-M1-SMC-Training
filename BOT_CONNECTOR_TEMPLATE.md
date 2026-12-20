# CSP Multi-Bot Connector (up to 20 bots)

The main Pocket Option userscript now exposes `unsafeWindow.__CSPBotBridge` / `window.__CSPBotBridge` with a 20-bot registry.

## Important

A connector transports a bot's **own** output to the dashboard. It does not create an analysis engine, infer signals from another script, or execute trades on that bot's behalf. Each bot must publish its own signal/analysis from its existing logic.

## Adapter template

Add this adapter to each compatible userscript, changing the ID/name/version and connecting the placeholder values to that script's actual variables:

```js
(function connectThisBot() {
  const W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  const BOT_ID = 'my-bot-unique-id'; // unique for every script/version instance
  const META = { name: 'My Bot', version: '1.0.0' };

  function connect() {
    const bridge = W.__CSPBotBridge;
    if (!bridge || typeof bridge.register !== 'function') return false;
    if (!bridge.register(BOT_ID, META)) return false;

    function publish() {
      // Replace these placeholders with THIS bot's actual live variables.
      bridge.publish(BOT_ID, {
        signal: mySignal,          // e.g. BUY / SELL / WAIT
        decision: myDecision,      // e.g. BUY / SELL / WAIT
        analysis: myAnalysisText,  // concise explanation of this bot's reasoning
        candle: myCandleSummary,   // e.g. M1 bullish body / bearish body
        entry: myEntryPrice,
        wins: myWins,
        losses: myLosses,
        draws: myDraws,
        status: 'LIVE',
        version: META.version
      });
    }

    // Call publish() whenever this bot updates its signal, entry or result.
    // Also call it once after registration to show its initial state.
    publish();
    return true;
  }

  // The main script may load after this userscript; retry briefly until bridge exists.
  let attempts = 0;
  const timer = setInterval(function () {
    attempts++;
    if (connect() || attempts >= 30) clearInterval(timer);
  }, 1000);
})();
```

## Dashboard fields

Each card can show Bot ID, version, decision, signal, analysis, candle summary, entry, W/L/D, connection status and last-update age. Cards can be hidden/restored and resized.

## Constraints

- Enable the main dashboard userscript on the same Pocket Option page.
- Enable each bot userscript separately and add/adapt its connector.
- Give every independently running bot a unique ID; duplicate IDs update the same card.
- A bot only reports the fields its own code actually supplies. If its internals are unknown, the adapter placeholders must be mapped by someone who can inspect that script.
- The dashboard is observational. A displayed signal does not mean an order was executed.
- Use demo mode while validating; do not assume live order execution has been tested.
