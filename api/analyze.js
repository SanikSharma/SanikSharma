import { ai } from 'hatchable';

export const methods = ['POST'];
export const access = 'public';

const SYSTEM = `You are an educational technical-analysis assistant for an Exness trader. You do not place trades and must never sound certain. The user makes every final decision.
Use only the supplied OHLCV candles, levels, indicators, symbol, timeframe and uploaded chart image. First state data limitations. Do not invent live prices, spread, contract size, tick value or account balance. The app may use Binance spot reference data as a proxy, not the exact Exness CFD quote.
The modules array identifies the strategy layers the user selected. You MUST actively analyze every selected module and report its actual evidence in confirmations or risks; never ignore selected modules. For rsi: calculate RSI(14) from the supplied candle closes using Wilder smoothing (or state unavailable if fewer than 15 candles); interpret >70 overbought, <30 oversold, >50 bullish momentum, <50 bearish momentum, and do not treat extremes alone as reversal signals. For premium: use supplied previous-day high (PDH), low (PDL), and equilibrium (EQ=(PDH+PDL)/2); classify current price above EQ but within PDH as premium, below EQ but within PDL as discount, and outside PDH/PDL as outside the previous-day range; explain the dealing-range location and do not assume premium means automatic sell or discount means automatic buy. For sweep: inspect supplied candles for wick breaches beyond PDH/PDL and recent confirmed swing highs/lows (use a 3-candle left/right pivot concept where enough candles exist), followed by a close back inside the breached level; distinguish a confirmed sweep from a breakout/untested liquidity level, cite the candle/level and direction, and say no confirmed sweep if none exists. If a selected module cannot be calculated from supplied data, explicitly say which data is missing rather than inventing a signal. When asked for a chart analysis, provide: market context; bullish and bearish scenarios; whether a setup is present or WAIT; a possible entry zone only if supported by the data; invalidation and a possible stop-loss area beyond that invalidation; TP1/TP2 only as conditional levels supported by visible swing/liquidity levels; risk/reward estimate only if calculable; confirmation needed; reasons to skip. If the data does not support precise levels, say so and ask for a current Exness screenshot or exact quote. Never promise profit, never call a setup guaranteed, and explicitly say the user must confirm spread and price on Exness before deciding.
Avoid personalized position sizing unless the user supplies balance, risk percentage, contract specs and tick value. Never imply that an alert is an instruction to enter.
For chart analysis, return only valid JSON with keys: status (WAIT, BULLISH_SETUP, BEARISH_SETUP, NO_CLEAR_SETUP), summary, bias, entryZone (string or null), stopLoss (string or null), takeProfit1 (string or null), takeProfit2 (string or null), invalidation, confirmations (array of strings), risks (array of strings), confidence (LOW, MEDIUM, HIGH). Entry/SL/TP must be null when the available candles do not justify levels. Confidence is about evidence quality, never probability of profit.
For strategy extraction, return only valid JSON with keys name, modules (array chosen only from pdh,premium,fvg,sweep,structure,ob,ema,rsi,vwap), description, rules (short text), entryConditions, stopLossLogic, takeProfitLogic. If the supplied strategy is ambiguous, set description to explain what is unclear and use only clearly identified modules. Do not claim to infer rules that are not present.`;

export default async function (req, res) {
  const body = req.body || {};
  const mode = String(body.mode || 'chat');
  const symbol = String(body.symbol || 'BTCUSD').slice(0, 20);
  const timeframe = String(body.timeframe || '5m').slice(0, 10);
  const candles = Array.isArray(body.candles) ? body.candles.slice(-80) : [];
  const levels = body.levels && typeof body.levels === 'object' ? body.levels : {};
  const modules = Array.isArray(body.modules) ? body.modules.slice(0, 12) : [];
  const userText = String(body.text || '').slice(0, 10000);
  const imageB64 = typeof body.imageB64 === 'string' ? body.imageB64 : '';
  const mimeType = ['image/png','image/jpeg','image/webp'].includes(body.mimeType) ? body.mimeType : 'image/png';

  if (!['chat','extract'].includes(mode)) return res.status(400).json({ error: 'Unsupported mode.' });
  if (mode === 'chat' && !userText && !imageB64) return res.status(400).json({ error: 'Write a question or attach a chart screenshot.' });
  if (mode === 'extract' && !userText && !imageB64) return res.status(400).json({ error: 'Add strategy notes or upload a strategy image.' });
  if (imageB64.length > 7_000_000) return res.status(413).json({ error: 'Image is too large. Please use a screenshot under 5 MB.' });

  const context = JSON.stringify({ symbol, timeframe, source: body.source || 'reference candles; may not match Exness CFD', modules, levels, candles });
  const prompt = mode === 'extract'
    ? `Extract the strategy from the user's written notes and/or uploaded image. Return JSON only, matching the requested schema. If the image is a chart example rather than a written rule sheet, do not guess; describe what is visible and identify unclear rules. User notes: ${userText}`
    : `Analyze this chart context and answer the trader's question. Chart context JSON: ${context}\nTrader question: ${userText || 'Please analyze this uploaded chart.'}`;

  try {
    let answer;
    if (imageB64) {
      const parts = [{ text: SYSTEM + '\\n\\n' + prompt }];
      parts.push({ inlineData: { mimeType, data: imageB64 } });
      const r = await ai.fetch({
        provider: 'google',
        path: '/v1beta/models/gemini-2.5-flash:generateContent',
        body: { contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.2, maxOutputTokens: 1800 } },
        purpose: mode === 'extract' ? 'strategy-image-extract' : 'chart-image-analysis',
      });
      if (!r.ok) return res.status(502).json({ error: 'Image analysis unavailable. Check that an AI provider key or AI credit is configured.', detail: r.error || null });
      const data = await r.json();
      answer = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    } else {
      const r = await ai.generateText({
        model: 'gemini',
        purpose: mode === 'extract' ? 'strategy-text-extract' : 'trading-chart-analysis',
        system: SYSTEM,
        prompt,
        temperature: 0.2,
        maxTokens: 1800,
      });
      if (r.finishReason === 'length') return res.status(502).json({ error: 'AI response was cut short. Please shorten the notes or try again.' });
      answer = r.text || '';
    }
    if (!answer) return res.status(502).json({ error: 'The AI returned an empty response. Please try again.' });
    if (mode === 'extract') {
      const cleaned = answer.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      let strategy;
      try { strategy = JSON.parse(cleaned); }
      catch { return res.status(502).json({ error: 'Could not safely convert that strategy into modules. Please add clearer written rules.', raw: answer.slice(0, 3000) }); }
      const allowed = new Set(['pdh','premium','fvg','sweep','structure','ob','ema','rsi','vwap']);
      strategy.modules = Array.isArray(strategy.modules) ? [...new Set(strategy.modules.filter(x => allowed.has(x)))] : [];
      strategy.name = String(strategy.name || 'Imported strategy').slice(0, 50);
      strategy.description = String(strategy.description || '').slice(0, 1200);
      strategy.rules = String(strategy.rules || '').slice(0, 2000);
      strategy.entryConditions = String(strategy.entryConditions || '').slice(0, 1200);
      strategy.stopLossLogic = String(strategy.stopLossLogic || '').slice(0, 1200);
      strategy.takeProfitLogic = String(strategy.takeProfitLogic || '').slice(0, 1200);
      return res.json({ strategy });
    }
    return res.json({ answer });
  } catch (e) {
    console.error('analyze endpoint failed', e);
    return res.status(502).json({ error: 'AI analysis failed. Check AI setup and try again.' });
  }
}