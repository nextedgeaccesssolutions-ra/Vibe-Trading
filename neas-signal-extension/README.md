# NEAS Live Market Signal v2.1.0

Floating Chrome Manifest V3 panel for read-only market monitoring on Pocket Option pages.

## Live data path
1. Detect a supported crypto/USDT symbol from visible page text.
2. Refuses OTC, forex, synthetic, unsupported or ambiguous instruments.
3. Loads up to 200 historical closed candles from Binance Spot public REST API.
4. Subscribes to Binance Spot public WebSocket klines.
5. Computes EMA(9), EMA(21), and Wilder RSI(7) from closed OHLC candles.
6. Emits BUY/SELL only when every checklist condition matches; otherwise WAIT.
7. Desktop notification is emitted once per signal direction per closed candle.

## Signal checklist
- BUY: EMA9 > EMA21; both EMA values rising versus the prior closed candle; RSI7 > 50 and <= 70; latest closed candle bullish.
- SELL: EMA9 < EMA21; both EMA values falling; RSI7 >= 30 and < 50; latest closed candle bearish.
- WAIT: insufficient data, forming candle, stale/disconnected feed, unsupported instrument, or any failed condition.

## Important limitations
Pocket Option OTC prices are broker-specific synthetic quotes. Binance Spot candles are NOT a valid substitute for USD/CLP OTC or any other OTC/forex/synthetic instrument. The supplied screenshot shows USD/CLP OTC; the extension must remain WAIT on that chart. Do not interpret the Binance stream as the broker's live chart.
This extension is read-only: it does not click BUY/SELL, change expiry, submit orders, or control an auto-clicker. Signals are informational, not a promise of performance.

## Install
1. Open chrome://extensions.
2. Enable Developer mode.
3. Choose Load unpacked and select the `neas-signal-extension` folder.
4. Refresh the Pocket Option tab.
5. For a supported crypto/USDT spot symbol only, select interval and click CONNECT FEED.
