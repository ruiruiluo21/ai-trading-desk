/* ==========================================================================
 * pool.js — 东方财富「涨停池 / 跌停池 / 炸板池」
 *
 * 为什么必须单独接这个：腾讯 qt.gtimg.cn 是**逐只报价**接口，它能告诉你
 * 「这一只是不是涨停」（我们已在用它的权威涨停价字段核定），但**给不出**
 * 「今天几连板、封单多大、几点封的、有没有炸过板」。这些恰好是判断短线
 * 情绪与龙头梯队的关键，只能从东财的「涨停池」类接口拿。
 *
 * 接口实测（2026-09-22，同一 UT 令牌，全部为 push2ex 家族）：
 *   getTopicZTPool  涨停池 → data.tc 家数 + data.pool 明细（含连板/封单/封板时间）
 *   getTopicDTPool  跌停池 → 同上（连板字段为 days，封单在 fba）
 *   getTopicZBPool  炸板池 → data.tc 家数可用；明细常为空，故只取家数
 *                         （封板率 = 涨停 / (涨停 + 炸板) 是情绪核心指标）
 *
 * 字段（ZT 明细）：
 *   c 代码 · m 市场(0深/1沪，北交所也是0，所以不可用于拼前缀) · n 名称
 *   p 现价×100 · zdp 涨跌幅% · amount 成交额(元) · ltsz 流通市值 · tshare 总市值
 *   hs 换手率% · lbc 连板数 · fbt 首次封板时间(HHMMSS) · lbt 最后封板时间
 *   fund 封单额(元) · zbc 炸板次数 · hybk 所属行业 · zttj { days, ct } 近期涨停统计
 *
 * 【口径】东财池**剔除 ST**（实测池内 ST 数为 0）。但工作台自算口径是含 ST 的
 * （ST 股当前同样按 10% 涨跌幅交易，与主板普通股一致，没有理由特殊剔除）。
 * 所以这里只负责提供「明细与梯队」，家数主口径仍由 sina.js 的权威价核定给出，
 * 两者都在快照里，前端分别标注，不会混淆。
 * ========================================================================== */
'use strict';

const clock = require('./clock');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const REF = 'https://quote.eastmoney.com/';
const BASE = 'https://push2ex.eastmoney.com';
const UT = '7eea3edcaed734bea9cbfc24409ed989';
const PAGE_SIZE = 500;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJson(url, { timeout = 12000, retries = 1 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Referer: REF }, signal: ctrl.signal });
      clearTimeout(tid);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return JSON.parse(await res.text());
    } catch (e) {
      clearTimeout(tid);
      lastErr = e;
      if (i < retries) await sleep(400 * (i + 1));
    }
  }
  throw new Error(`EastMoney pool error: ${lastErr ? lastErr.message : 'unknown'}`);
}

/* 取单个池。东财对无数据的日子返回 data:null，这里统一成空池，不算失败。 */
async function fetchPool(kind, date, sort) {
  const url = `${BASE}/getTopic${kind}Pool?ut=${UT}&dpt=wz.ztzt` +
    `&Pageindex=0&pagesize=${PAGE_SIZE}&sort=${encodeURIComponent(sort)}&date=${date}`;
  const j = await getJson(url);
  const d = j && j.data;
  if (!d) return { tc: 0, pool: [] };
  return { tc: +d.tc || 0, pool: Array.isArray(d.pool) ? d.pool : [] };
}

/* 代码 → 市场前缀。
 * 不能用池里的 m 字段：北交所（920xxx）的 m 也是 0，会被误拼成深市。 */
function marketOf(code) {
  const c = String(code || '');
  if (/^(4|8|92)/.test(c)) return 'bj';
  if (c.startsWith('6')) return 'sh';
  return 'sz';
}

/* 封板时间 92500 → "09:25" */
function fmtSealTime(v) {
  const s = String(v == null ? '' : v).padStart(6, '0');
  if (!/^\d{6}$/.test(s)) return '';
  return `${s.slice(0, 2)}:${s.slice(2, 4)}`;
}

function num(v, digits = 2) {
  const n = +v;
  return isFinite(n) ? +n.toFixed(digits) : 0;
}

/* ---------- 明细标准化 ---------- */
function normUp(x) {
  return {
    code: String(x.c || ''),
    market: marketOf(x.c),
    name: x.n || '',
    price: num((x.p || 0) / 100),
    changePct: num(x.zdp),
    amount: x.amount || 0,
    floatCap: x.ltsz || 0,
    turnover: num(x.hs),
    boards: +x.lbc || 1,
    firstSeal: fmtSealTime(x.fbt),
    lastSeal: fmtSealTime(x.lbt),
    sealAmount: x.fund || 0,
    breakTimes: +x.zbc || 0,
    industry: x.hybk || '',
    statDays: (x.zttj && +x.zttj.days) || 0,
    statCount: (x.zttj && +x.zttj.ct) || 0,
  };
}

/* 跌停池字段与涨停池不同：连板用 days，封单首选 fba（fund 量级明显更小，
 * 推断为「成交/资金」类字段），另含 oc 开板次数。 */
function normDown(x) {
  return {
    code: String(x.c || ''),
    market: marketOf(x.c),
    name: x.n || '',
    price: num((x.p || 0) / 100),
    changePct: num(x.zdp),
    amount: x.amount || 0,
    floatCap: x.ltsz || 0,
    turnover: num(x.hs),
    days: +x.days || 1,
    lastSeal: fmtSealTime(x.lbt),
    sealAmount: x.fba || x.fund || 0,
    openTimes: +x.oc || 0,
    industry: x.hybk || '',
  };
}

/* ---------- 交易日回退 ----------
 * 盘中今天就有数据；盘前、周末、节假日则今天为空，需要退回最近一个有数据的
 * 交易日。这里按北京时间倒推候选日期（节假日无法预知，靠「池为空」自然跳过）。 */
function recentTradeDates(now = new Date(), n = 7) {
  const out = [];
  const cn = new Date(now.getTime() + clock.CN_OFFSET);
  for (let i = 0; i < n * 2 + 4 && out.length < n; i++) {
    const d = new Date(cn.getTime() - i * 86400000);
    const w = d.getUTCDay();
    if (w === 0 || w === 6) continue;
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    out.push(`${y}${m}${dd}`);
  }
  return out;
}

/* 找到最近一个有涨停/跌停数据的交易日 */
async function loadPools(now = new Date()) {
  let lastErr = null;
  for (const date of recentTradeDates(now)) {
    try {
      const [zt, dt, zb] = await Promise.all([
        fetchPool('ZT', date, 'fbt:asc'),
        fetchPool('DT', date, 'fund:asc'),
        fetchPool('ZB', date, 'fund:asc').catch(() => ({ tc: 0, pool: [] })),
      ]);
      if (zt.tc > 0 || dt.tc > 0) return { date, zt, dt, zb };
    } catch (e) {
      lastErr = e;              // 网络失败：记下错误继续试前一天
    }
  }
  if (lastErr) throw lastErr;
  return null;                   // 最近 7 个工作日都没有数据（长假/首次运行）
}

/* ---------- 梯队构建 ---------- */
function buildLadder({ date, zt, dt, zb }) {
  const ups = (zt.pool || []).map(normUp);
  const downs = (dt.pool || []).map(normDown);

  // 按连板数分组，从高到低；组内按封单额从大到小（谁更"硬"排前面）
  const map = new Map();
  for (const s of ups) {
    const b = s.boards || 1;
    if (!map.has(b)) map.set(b, []);
    map.get(b).push(s);
  }
  const boards = [...map.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([b, arr]) => ({
      boards: b,
      count: arr.length,
      sealAmount: arr.reduce((a, s) => a + (s.sealAmount || 0), 0),
      stocks: arr.slice().sort((x, y) => (y.sealAmount || 0) - (x.sealAmount || 0)),
    }));

  const maxBoards = boards.length ? boards[0].boards : 0;
  const lianbanCount = ups.filter(s => (s.boards || 1) >= 2).length;
  const sealAmountTotal = ups.reduce((a, s) => a + (s.sealAmount || 0), 0);

  /* 封板率 = 涨停 / (涨停 + 炸板)。这是短线情绪最灵敏的温度计：
   * 高封板率说明接力意愿强，低封板率（炸板多）说明分歧大、次日容易核按钮。 */
  const zbTotal = (zb && zb.tc) || 0;
  const denom = (zt.tc || 0) + zbTotal;
  const sealRate = denom > 0 ? num((zt.tc || 0) / denom * 100, 1) : null;

  // 龙头 = 最高板中封单最大者（同一梯队里资金最认可的）
  let lead = null;
  if (boards.length && boards[0].stocks.length) {
    const t = boards[0].stocks[0];
    lead = {
      name: t.name, code: t.code, market: t.market, boards: t.boards,
      sealAmount: t.sealAmount, industry: t.industry, firstSeal: t.firstSeal,
      changePct: t.changePct,
    };
  }

  const maxDownDays = downs.reduce((a, s) => Math.max(a, s.days || 1), 0);

  const parts = [];
  if (maxBoards >= 2) parts.push(`最高 ${maxBoards} 板${lead ? `（${lead.name}）` : ''}`);
  parts.push(`涨停 ${zt.tc || 0} 只`);
  if (lianbanCount) parts.push(`连板 ${lianbanCount} 只`);
  if (sealRate != null) parts.push(`封板率 ${sealRate}%`);
  if (dt.tc) parts.push(`跌停 ${dt.tc} 只`);

  return {
    source: 'eastmoney',
    date,
    up: {
      poolTotal: zt.tc || 0,          // 东财口径（不含 ST）
      ourTotal: null,                 // 由 store 用自算口径（含 ST）填充
      maxBoards,
      lianbanCount,
      sealRate,
      broken: zbTotal,
      sealAmountTotal,
      boards,
    },
    down: {
      poolTotal: dt.tc || 0,
      ourTotal: null,
      maxDays: maxDownDays,
      stocks: downs.slice().sort((a, b) => (b.sealAmount || 0) - (a.sealAmount || 0)),
    },
    lead,
    summary: parts.join(' · '),
  };
}

/* ---------- 对外接口（带短缓存，避免 buildNow 频繁触发重复请求） ---------- */
const TTL = 60 * 1000;
let cache = { at: 0, data: null };
let inflight = null;

async function ladder(now = new Date()) {
  if (cache.data && Date.now() - cache.at < TTL) return cache.data;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const raw = await loadPools(now);
      if (!raw) return cache.data;                       // 实在没有就用上一次的
      const data = buildLadder(raw);
      cache = { at: Date.now(), data };
      return data;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

module.exports = { ladder, loadPools, buildLadder, marketOf, _reset: () => { cache = { at: 0, data: null }; } };
