/* ==========================================================================
 * em.js — 东方财富公开行情接口封装（免 token）
 *
 * 缩放约定（已实测确定，避免歧义）：
 *   - stock/get（单只详情）的 f43/f60 等价格字段为「元 × 1000」，故 /1000。
 *     实测：300857 返回 24741 → 24.741 ✓
 *   - clist（个股批量 m:0+t:6）的 f3 = 涨跌幅，已是百分比数值（如 2.35 表示 +2.35%），直接使用。
 *   - clist（板块批量 m:90+t:2）的 f3 = 涨跌幅，是「百分点×100」整数（如 -69 表示 -0.69%），须 /100。
 *   - clist 的 f62 = 主力净流入（元），/1e8 得「亿」。
 *   - clist 的 f8 = 换手率（%），f104/f105 = 板块内涨/跌家数（计数）。
 *   → 全市场扫描只用 f3/f62/f8，价格/K线只对筛选出的 Top 股用 stock/get，
 *     从而完全绕开 clist 价格字段不确定的缩放问题。
 *
 * 所有函数：成功返回归一化对象；失败抛错由调用方重试。
 * ========================================================================== */
'use strict';
const BASE_PUSH = 'https://push2.eastmoney.com/api/qt';
const BASE_HIS  = 'https://push2his.eastmoney.com/api/qt';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

async function getJson(url, { timeout = 12000, retries = 2, retryBase = 500 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Referer': 'https://quote.eastmoney.com/' },
        signal: ctrl.signal,
      });
      clearTimeout(tid);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const txt = await res.text();
      const json = txt.trim().startsWith('jsonp')
        ? JSON.parse(txt.slice(txt.indexOf('(') + 1, txt.lastIndexOf(')')))
        : JSON.parse(txt);
      return json;
    } catch (e) {
      clearTimeout(tid);
      lastErr = e;
      if (i < retries) await new Promise(r => setTimeout(r, retryBase * (i + 1)));
    }
  }
  const host = (() => { try { return new URL(url).host; } catch { return 'eastmoney'; } })();
  const kind = lastErr && lastErr.name === 'AbortError' ? 'timeout' : 'network';
  throw new Error(`EastMoney ${kind} error (${host}): ${lastErr ? lastErr.message : 'unknown'}`);
}

const secidOf = (code) => (code.startsWith('6') || code.startsWith('9') ? '1.' : '0.') + code;

/* ---------- 单只实时报价（stock/get，价格 /1000） ---------- */
async function quoteBySecid(secid) {
  const fields = 'f43,f44,f45,f46,f47,f48,f57,f58,f60,f86,f116,f117,f168,f169,f170';
  const url = `${BASE_PUSH}/stock/get?secid=${secid}&fields=${fields}`;
  const d = await getJson(url);
  const x = d.data || {};
  const p = (v) => (v ? +(v / 1000).toFixed(2) : 0);
  return {
    secid,
    code: (x.f57 || secid.split('.')[1] || '').toString(),
    name: x.f58 || '',
    price: p(x.f43),
    high: p(x.f44),
    low: p(x.f45),
    open: p(x.f46),
    prevClose: p(x.f60),
    changePct: +(((x.f43 - x.f60) / x.f60) * 100).toFixed(2),
    change: +((x.f43 - x.f60) / 1000).toFixed(2),
    amount: x.f51 || 0,
    volume: x.f47 || 0,
    turnover: x.f168 || 0,
    mktcap: (x.f116 || 0) / 1e8,
    floatcap: (x.f117 || 0) / 1e8,
    time: x.f86 || 0,
  };
}

async function quote(code) { return quoteBySecid(secidOf(code)); }

/* ---------- 四大指数（逐个 stock/get，避免 clist 缩放歧义） ---------- */
const INDEX_SECIDS = {
  '000001': { secid: '1.000001', name: '上证指数' },
  '399001': { secid: '0.399001', name: '深证成指' },
  '399006': { secid: '0.399006', name: '创业板指' },
  '000300': { secid: '1.000300', name: '沪深300' },
};
async function indices() {
  const out = [];
  for (const code of Object.keys(INDEX_SECIDS)) {
    const m = INDEX_SECIDS[code];
    try {
      const q = await quoteBySecid(m.secid);
      out.push({ code, name: m.name, price: q.price, changePct: q.changePct, change: q.change });
    } catch { /* 单指数失败不影响其余 */ }
  }
  return out;
}

/* ---------- 行业板块排行（按主力净流入） ---------- */
async function sectors(pz = 12) {
  const url = `${BASE_PUSH}/clist/get?pn=1&pz=${pz}&fs=m:90+t:2` +
    `&fields=f12,f13,f14,f3,f62,f184,f104,f105&fid=f62`;
  const d = await getJson(url);
  const diff = Array.isArray(d.data?.diff) ? d.data.diff : [];
  return diff.map(x => ({
    code: x.f12, name: x.f14,
    changePct: (x.f3 || 0) / 100,
    mainInflow: (x.f62 || 0) / 1e8,
    turnover: x.f184,
    up: x.f104, down: x.f105,
  }));
}

/* ---------- K 线（klt: 101=日 1=1分钟 5=5分钟） ---------- */
async function kline(code, klt = 101, n = 120) {
  const url = `${BASE_HIS}/stock/kline/get?secid=${secidOf(code)}&klt=${klt}&fqt=1` +
    `&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61` +
    `&beg=0&end=20500101`;
  const d = await getJson(url);
  if (!d.data || !d.data.klines) return [];
  return d.data.klines.slice(-n).map(s => {
    const a = s.split(',');
    return {
      date: a[0],
      open: +a[1], high: +a[2], low: +a[3], close: +a[4],
      volume: +a[5], amount: +a[6], amplitude: +a[7], changePct: +a[8], change: +a[9], turnover: +a[10],
    };
  });
}

/* ---------- 全 A 快照（用于宽度统计 + 全市场筛选）
 * 只用 f3(涨跌幅,%) / f62(主力净流入,元) / f8(换手,%) —— 不依赖价格缩放。 */
async function allStocks() {
  const fs = 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23'; // 沪A/深A/创业板/科创板
  const fields = 'f12,f13,f14,f3,f6,f62,f8,f116,f117,f23,f15,f16,f17,f18';
  const out = [];
  for (let pn = 1; pn <= 6; pn++) {
    const url = `${BASE_PUSH}/clist/get?pn=${pn}&pz=1000&fs=${fs}&fields=${fields}&fid=f3`;
    const d = await getJson(url);
    const diff = Array.isArray(d.data?.diff) ? d.data.diff : [];
    if (!diff.length) break;
    for (const x of diff) {
      const code = x.f12, market = x.f13;
      out.push({
        secid: market + '.' + code,
        code, market,
        name: x.f14,
        changePct: x.f3,
        amount: (x.f6 || 0),            // 成交额(元)
        mainInflow: (x.f62 || 0) / 1e8,
        turnover: x.f8,
        mktcap: (x.f116 || 0) / 1e8,
        floatcap: (x.f117 || 0) / 1e8,
        pb: x.f23,
        high: x.f15, low: x.f16, open: x.f17, prevClose: x.f18,
        isST: /ST|S\*|退/.test(x.f14 || ''),
      });
    }
    if (diff.length < 1000) break;
  }
  return out;
}

/* ---------- 北向资金（沪深港通，可选） ---------- */
async function northbound() {
  try {
    const url = `${BASE_PUSH}/kamt/get?fields1=f1,f2,f3,f4&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65`;
    const d = await getJson(url);
    const x = d.data;
    if (!x) return { ok: false, total: 0 };
    return { ok: true, sh: +(x.sh || 0) / 1e8, sz: +(x.sz || 0) / 1e8, total: +((x.sh || 0) + (x.sz || 0)) / 1e8 };
  } catch { return { ok: false, total: 0 }; }
}

/* ---------- 涨停/跌停家数（从快照派生） ---------- */
function limitCounts(stocks) {
  let up = 0, down = 0, flat = 0, limitUp = 0, limitDown = 0;
  for (const s of stocks) {
    const c = s.changePct || 0;
    if (c >= 9.8) limitUp++;
    else if (c <= -9.8) limitDown++;
    if (c > 0.05) up++; else if (c < -0.05) down++; else flat++;
  }
  return { up, down, flat, limitUp, limitDown };
}

module.exports = {
  secidOf, quote, quoteBySecid, indices, sectors, kline, allStocks, northbound, limitCounts, getJson,
};
