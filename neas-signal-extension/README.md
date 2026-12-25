# NEAS Dual-Feed Live Signal v2.2.0

Floating Chrome Manifest V3 research and alert panel. Read-only: it does not submit broker orders or click BUY/SELL.

## Feed A — Crypto Spot
- Binance Spot REST historical candles + public WebSocket klines.
- Supported symbols are explicitly allowlisted in background.js.
- Signals use closed candles only.

## Feed B — Independent OTC research
- OTCharts is an independent third-party provider, not Pocket Option and not broker-authorized.
- OTC prices are separate from interbank FX and Binance Spot; never blend these series.
- Requires a local gateway at 127.0.0.1:8765 and OTCHARTS_API_KEY set in the gateway process environment.
- The API key must never be placed in extension files, browser storage, GitHub, or page scripts.
- Historical endpoint: GET /v1/candles?venue=otc&symbol=EURUSD_otc&tf=60&limit=200
- Live endpoint: GET /v1/stream?venue=otc&symbol=EURUSD_otc
- Source label always states INDEPENDENT OTC DATA · NOT BROKER-AUTHORIZED.

## Gateway
Run the separate neas-market-data/otc_gateway.py service on 127.0.0.1:8765. Set OTCHARTS_API_KEY as an environment variable. The gateway proxies only read-only data and never accesses Pocket Option credentials or sessions.

## Signal policy
EMA9/EMA21 trend + Wilder RSI7 + closed candle direction. Any missing, invalid, forming, stale, or disconnected data must result in WAIT. OTC stream payloads are not yet signal-qualified until candle-close confirmation is implemented and tested; no BUY/SELL should be emitted from an unconfirmed OTC candle.

## Install
Extract the extension folder, open chrome://extensions, enable Developer mode, choose Load unpacked, and select neas-signal-extension. Refresh the trading page. The OTC feed remains unavailable until the local gateway is configured with a valid provider key.
