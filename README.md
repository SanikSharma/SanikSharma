# Exness Strategy Analyzer

Source code exported from the Hatchable project (Version 6).

## Project files
- `public/index.html` — browser dashboard, chart, strategy layers and UI.
- `api/analyze.js` — AI chart-analysis and strategy-extraction endpoint.
- `public/tradingview-indicator.pine` — TradingView Pine Script companion.
- `hatchable.toml` — Hatchable AI configuration.
- `public/README.txt` and `public/QUICKSTART.txt` — project notes and setup instructions.

## Important notes
- This is an analysis/education tool; it does not connect to an Exness account or place orders.
- Free reference candles are not guaranteed to match Exness CFD quotes, spread or contract specifications. Compare prices with the Exness platform before making any decision.
- AI analysis requires a supported AI provider key or platform AI credits configured in Hatchable.
- Trading signals and levels are conditional technical-analysis ideas, not financial advice or guaranteed outcomes. Backtest and demo-test first.

## Deployment
The application was built and deployed with Hatchable. The `hatchable.toml` file documents the AI setup requirement; deployment/runtime hosting is still managed by Hatchable.
