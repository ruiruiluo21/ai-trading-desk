/* ==========================================================================
 * local.js — 用户私人数据的本地存储层
 *
 * 为什么单独一层：
 *   自选、持仓、交易记录属于「只有你才知道」的数据，任何行情接口都给不了。
 *   此前这三处显示的是 data.js 里写死的样例，且实时模式下会被过滤成空表 ——
 *   既不是你的数据，也不是真实数据。现在改为：
 *
 *     1. 默认空。没有数据就显示明确的空态说明，绝不用样例冒充你的记录。
 *     2. 录入即持久化到 localStorage，刷新/关掉浏览器都不丢。
 *     3. 录入的代码通过 /api/quote 单独取行情（它们通常不在全市场筛选池内），
 *        取到后派发 atd:quotes 事件，由 app.js 重渲染。
 *
 * 存储键：atd.local.v1
 * 加载顺序（index.html）：data.js → local.js → live.js → app.js
 * ========================================================================== */
(function () {
  'use strict';

  var KEY = 'atd.local.v1';
  var isCode = function (v) { return /^\d{6}$/.test(String(v || '')); };

  function blank() { return { watchlist: [], positions: [], trades: [], aiLoad: null, seeded: false }; }

  function read() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
      var d = blank();
      if (Array.isArray(o.watchlist)) d.watchlist = o.watchlist.filter(isCode);
      if (Array.isArray(o.positions)) {
        d.positions = o.positions.filter(function (p) {
          return p && isCode(p.code) && isFinite(+p.cost) && +p.cost > 0 && isFinite(+p.shares) && +p.shares > 0;
        }).map(function (p) {
          return {
            code: String(p.code), cost: +p.cost, shares: Math.round(+p.shares),
            buyDate: String(p.buyDate || ''), reason: String(p.reason || ''),
          };
        });
      }
      if (Array.isArray(o.trades)) {
        d.trades = o.trades.filter(function (t) {
          return t && isCode(t.code) && (t.side === 'buy' || t.side === 'sell') && isFinite(+t.price) && +t.price > 0;
        }).map(function (t) {
          return {
            date: String(t.date || ''), code: String(t.code), side: t.side,
            price: +t.price, shares: Math.round(+t.shares || 0),
            reason: String(t.reason || ''), planned: !!t.planned,
            result: (t.result === null || t.result === undefined || t.result === '') ? null : +t.result,
          };
        });
      }
      if (typeof o.aiLoad === 'number' && o.aiLoad >= 0 && o.aiLoad <= 100) d.aiLoad = o.aiLoad;
      d.seeded = !!o.seeded;
      return d;
    } catch (e) { return blank(); }
  }

  var data = read();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) { console.warn('[local] 写入失败（可能是隐私模式）：', e.message); }
  }

  /* 行情缓存：内存态。私人标的的实时价，通过 /api/quote 按需拉取。
   * code → { name, price, changePct, high, low, prevClose, turnover } */
  var quotes = {};
  var inflight = null;

  function allCodes() {
    var s = {};
    data.watchlist.forEach(function (c) { s[c] = 1; });
    data.positions.forEach(function (p) { s[p.code] = 1; });
    return Object.keys(s);
  }

  /* 拉取私人标的行情。未取到的代码保持缺失，由界面显示「暂无行情」，
   * 不用上一个交易日的价格冒充实时。 */
  function fetchQuotes(force) {
    var codes = allCodes();
    if (!codes.length) return Promise.resolve(quotes);
    if (inflight && !force) return inflight;
    inflight = fetch('/api/quote?codes=' + codes.join(','), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.quotes) {
          Object.keys(j.quotes).forEach(function (c) { quotes[c] = j.quotes[c]; });
          window.dispatchEvent(new CustomEvent('atd:quotes', { detail: { ok: true } }));
        }
        return quotes;
      })
      .catch(function (e) {
        window.dispatchEvent(new CustomEvent('atd:quotes', { detail: { ok: false, error: String(e.message) } }));
        return quotes;
      })
      .then(function (q) { inflight = null; return q; });
    return inflight;
  }

  var api = {
    all: function () { return data; },
    quotes: function () { return quotes; },
    quoteOf: function (code) { return quotes[code] || null; },
    aiLoad: function (fallback) { return data.aiLoad === null ? fallback : data.aiLoad; },
    seeded: function () { return data.seeded; },
    codes: allCodes,
    /* 供 live.js / 顶栏刷新按钮按需重拉私人标的行情 */
    fetchQuotes: fetchQuotes,

    /* ---- 自选 ---- */
    has: function (code) { return data.watchlist.indexOf(String(code)) >= 0; },
    addWatch: function (codes) {
      var list = (Array.isArray(codes) ? codes : [codes]).map(String).filter(isCode);
      var added = list.filter(function (c) { return data.watchlist.indexOf(c) < 0; });
      data.watchlist = data.watchlist.concat(added);
      if (added.length) { save(); fetchQuotes(); }
      return added;
    },
    removeWatch: function (code) {
      data.watchlist = data.watchlist.filter(function (c) { return c !== String(code); });
      save();
    },

    /* ---- 持仓 ---- */
    addPosition: function (p) {
      if (!p || !isCode(p.code) || !(p.cost > 0) || !(p.shares > 0)) return false;
      data.positions = data.positions.filter(function (x) { return x.code !== String(p.code); });
      data.positions.push({
        code: String(p.code), cost: +p.cost, shares: Math.round(+p.shares),
        buyDate: String(p.buyDate || ''), reason: String(p.reason || ''),
      });
      save(); fetchQuotes();
      return true;
    },
    removePosition: function (code) {
      data.positions = data.positions.filter(function (x) { return x.code !== String(code); });
      save();
    },

    /* ---- 交易记录 ---- */
    addTrade: function (t) {
      if (!t || !isCode(t.code) || !(t.price > 0)) return false;
      data.trades.unshift({
        date: String(t.date || ''), code: String(t.code), side: t.side === 'sell' ? 'sell' : 'buy',
        price: +t.price, shares: Math.round(+t.shares || 0),
        reason: String(t.reason || ''), planned: !!t.planned,
        result: (t.result === '' || t.result === null || t.result === undefined) ? null : +t.result,
      });
      save(); fetchQuotes();
      return true;
    },
    removeTrade: function (i) {
      data.trades.splice(i, 1);
      save();
    },

    /* ---- 个人设定 ---- */
    setAiLoad: function (n) {
      var v = Math.max(0, Math.min(100, Math.round(+n)));
      data.aiLoad = isFinite(v) ? v : null;
      save();
      return data.aiLoad;
    },

    /* ---- 示例数据（明确标注为示例，可一键清空）---- */
    loadDemo: function () {
      data.watchlist = ['600519', '300750', '688008', '002594'];
      data.positions = [
        { code: '600519', cost: 1450, shares: 100, buyDate: '示例', reason: '示例：回踩月线企稳，风险位 1400' },
        { code: '300750', cost: 178.5, shares: 400, buyDate: '示例', reason: '示例：板块走强后跟随介入' },
      ];
      data.trades = [
        { date: '示例', code: '600519', side: 'buy', price: 1450, shares: 100, reason: '示例：回踩月线企稳', planned: true, result: null },
        { date: '示例', code: '002594', side: 'sell', price: 112.4, shares: 300, reason: '示例：跌破预设风险位止损', planned: true, result: -3.1 },
      ];
      data.seeded = true;
      save(); fetchQuotes();
    },
    clearAll: function () {
      data = blank();
      quotes = {};
      try { localStorage.removeItem(KEY); } catch (e) { /* 忽略 */ }
      save();
    },
  };

  window.Local = api;

  /* 行情缓存过期后按需刷新（页面可见时每 5 分钟） */
  setInterval(function () {
    if (document.visibilityState === 'visible' && allCodes().length) fetchQuotes(true);
  }, 5 * 60 * 1000);
})();
