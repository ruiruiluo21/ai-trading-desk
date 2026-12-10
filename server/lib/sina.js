/* ==========================================================================
 * sina.js — 新浪财经公开接口封装（免 token）
 *
 * 为什么需要它：东方财富 push2 接口在本机已完全不可用（网络层失败），
 * 而"全市场涨跌家数 / 涨跌停 / 成交额"这类市场宽度数据必须覆盖全市场
 * 才有意义（腾讯快照只有一百多只样本，会造成周期判断失真）。
 *
 * 实测结论（2026-09-22）：
 *   - Market_Center.getHQNodeData  每页上限 100 条（num=1000 也只回 100），
 *     全 A 约 5566 只 → 需约 56 页；返回 UTF-8 JSON。
 *   - Market_Center.getHQNodeStockCount?node=hs_a  → 返回全 A 总数。
 *   - newSinaHy.php  → 新浪行业板块（约 49 个行业），**GBK 编码**，
 *     返回形如 `var S_Finance_bankuai_sinaindustry = {...}`，需截取 JSON 段。
 *     每个板块值为逗号分隔字符串：
 *       [0]板块代码 [1]名称 [2]家数 [3]平均价 [4]涨跌额 [5]涨跌幅(%)
 *       [6]总成交量 [7]总成交额(元) [8]领涨股代码 [9]领涨股涨幅(%) [10]领涨股价
 *       [11]领涨股涨跌额 [12]领涨股名称
 * ========================================================================== */
'use strict';

const tx = require('./tx');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const HOST = 'http://vip.stock.finance.sina.com.cn';
const REF = 'https://finance.sina.com.cn/';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getText(url, { enc = 'utf8', timeout = 12000, retries = 2 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Referer: REF }, signal: ctrl.signal });
      clearTimeout(tid);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = await res.arrayBuffer();
      return new TextDecoder(enc).decode(buf);
    } catch (e) {
      clearTimeout(tid);
      lastErr = e;
      if (i < retries) await sleep(400 * (i + 1));
    }
  }
  throw new Error(`Sina error: ${lastErr ? lastErr.message : 'unknown'}`);
}

/* ---------- 行业板块（真实分类，含成分家数与领涨股） ---------- */
async function industries() {
  const txt = await getText(`${HOST}/q/view/newSinaHy.php`, { enc: 'gbk' });
  const i = txt.indexOf('{'), k = txt.lastIndexOf('}');
  if (i < 0 || k <= i) return [];
  let obj;
  try { obj = JSON.parse(txt.slice(i, k + 1)); } catch { return []; }
  return Object.values(obj).map(v => {
    const f = String(v).split(',');
    return {
      code: f[0] || '',
      name: f[1] || '',
      count: +f[2] || 0,
      changePct: +f[5] || 0,                     // 已是百分数，无需再换算
      amount: +f[7] || 0,                        // 元
      leadCode: String(f[8] || '').replace(/^(sh|sz|bj)/i, ''),
      leadName: f[12] || '',
      leadChangePct: +f[9] || 0,
    };
  }).filter(x => x.name && x.count > 0).sort((a, b) => b.changePct - a.changePct);
}

/* ---------- 全市场统计 ---------- */
const PAGE = 100;
const CACHE_TTL = 10 * 60 * 1000;               // 全市场扫描较重，10 分钟内复用
let cache = { at: 0, data: null };
let inflight = null;

/* 【涨跌停判定】为什么不能只看涨幅：
 * 各板限制档位不同（主板 10%、创业板/科创板 20%、北交所 30%），ST 股当前同样按
 * 主板 10% 交易，新股上市首日则完全没有涨跌幅限制。用「涨幅 ≥ 9.8%」这类阈值法会
 * 同时产生两类错误（2026-09-22 实测）：
 *   ① 误判：涨 5.19% 的郑州煤电、涨 7.0% 的 *ST皇庭、跌 8.12% 的 ST椰岛，只因涨幅
 *      过了阈值就被算成涨/跌停，其实离涨跌停价还有一段；
 *   ② 错判：N世纪 +742%、N中塑股份 +683% 这类新股首日被算成「涨停」；
 *      而把 ST 阈值压到 4.8% 又会让所有小涨小跌的 ST 股统统被误算。
 * 正确做法：用行情接口给出的**权威涨停价/跌停价**（腾讯 qt.gtimg.cn 第 47/48 位，
 * 交易所口径）与现价逐分比对。为免把全市场 5500 只都请求一遍，先用「价位匹配」
 * 把可能封板的股票粗筛成候选（实测约 80 只），再只对候选拉权威价核验。 */
const CAND_RATES = [0.05, 0.10, 0.20, 0.30];   // 各档涨跌幅限制，仅用于粗筛候选
const r2 = v => Math.round(v * 100) / 100;
/* 两个容差用途不同，别混用：
 *   NEAR_CAND —— 粗筛候选用。候选价是我们自己按「昨收×档位」算的，与交易所四舍五入
 *                结果可能差 1 分，所以这里必须放宽。
 *   NEAR_LIMIT —— 权威价核定用。现价与涨停价来自同一来源（腾讯），不存在换算误差，
 *                只需吸收浮点噪声。实测放到 0.011 会把「收盘 12.06、跌停价 12.05」的
 *                科达制造误判成跌停（东财跌停池也不含它），故收紧到半分钱。 */
const NEAR_CAND = 0.011;
const NEAR_LIMIT = 0.005;
const NO_LIMIT_PCT = 31;                        // |涨幅| 超此值必为无涨跌幅限制日

function countFrom(rows) {
  let up = 0, down = 0, flat = 0, halted = 0, amount = 0;
  const cand = [];
  for (const r of rows) {
    const raw = parseFloat(r.changepercent);
    const pct = isFinite(raw) ? raw : 0;
    amount += parseFloat(r.amount) || 0;

    const price = parseFloat(r.trade) || 0;
    const prev = parseFloat(r.settlement) || 0;
    if (!(price > 0)) { halted++; continue; }     // 停牌股不参与涨跌家数
    if (pct > 0.01) up++; else if (pct < -0.01) down++; else flat++;

    if (Math.abs(pct) > NO_LIMIT_PCT || !(prev > 0)) continue;   // 无涨跌幅限制日
    const near = CAND_RATES.some(rate =>
      Math.abs(price - r2(prev * (1 + rate))) <= NEAR_CAND ||
      Math.abs(price - r2(prev * (1 - rate))) <= NEAR_CAND);
    if (near) cand.push(String(r.symbol));
  }
  return { total: rows.length, up, down, flat, halted, amount, cand };
}

/* 对候选逐个用权威涨跌停价核定。upLimit <= 0 表示无涨跌幅限制 → 不计入。 */
async function resolveLimits(cand) {
  const out = { limitUp: 0, limitDown: 0, verified: 0, degraded: false };
  if (!cand.length) return out;
  let info;
  try {
    info = await tx.limitInfo(cand);
  } catch (e) {
    out.degraded = true;
    return out;
  }
  for (const sym of cand) {
    const q = info[String(sym).replace(/^(sh|sz|bj)/i, '')];
    if (!q || !(q.price > 0) || !(q.upLimit > 0)) continue;
    out.verified++;
    if (Math.abs(q.price - q.upLimit) <= NEAR_LIMIT) out.limitUp++;
    else if (q.downLimit > 0 && Math.abs(q.price - q.downLimit) <= NEAR_LIMIT) out.limitDown++;
  }
  return out;
}

async function fetchPage(page) {
  const url = `${HOST}/quotes_service/api/json_v2.php/Market_Center.getHQNodeData` +
    `?page=${page}&num=${PAGE}&sort=symbol&asc=1&node=hs_a&symbol=&_s_r_a=page`;
  const txt = await getText(url);
  try { const j = JSON.parse(txt); return Array.isArray(j) ? j : []; } catch { return []; }
}

/* 并发拉取全市场A股明细（约 56 页）。单页失败不致命，已取到的仍然参与统计。 */
async function fetchAll({ concurrency = 6, maxPages = 60 } = {}) {
  const first = await fetchPage(1);
  const rows = [...first];
  if (first.length < PAGE) return rows;

  let total = 5600;
  try {
    const t = await getText(`${HOST}/quotes_service/api/json_v2.php/Market_Center.getHQNodeStockCount?node=hs_a`);
    const n = parseInt(String(t).replace(/[^0-9]/g, ''), 10);
    if (n > 0) total = n;
  } catch { /* 用默认估算 */ }

  const pages = Math.min(maxPages, Math.ceil(total / PAGE));
  const queue = [];
  for (let p = 2; p <= pages; p++) queue.push(p);

  let idx = 0;
  async function worker() {
    while (idx < queue.length) {
      const p = queue[idx++];
      try {
        const r = await fetchPage(p);
        if (r.length) rows.push(...r);
      } catch { /* 跳过该页 */ }
      await sleep(60);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  return rows;
}

/* 全市场统计。首次调用会阻塞（需拉约 56 页 + 核验候选，约 20 秒）；
 * 之后走「先返回缓存、后台再刷新」策略，避免盘中每次刷新都卡住接口。 */
function scheduleRefresh() {
  if (inflight) return inflight;
  inflight = fetchAll()
    .then(async rows => {
      const st = countFrom(rows);
      if (st.total < 1000) return null;              // 数据量不合理视为失败
      Object.assign(st, await resolveLimits(st.cand));
      delete st.cand;                                // 候选名单属内部实现，不对外暴露
      cache = { at: Date.now(), data: st };
      return st;
    })
    .catch(() => null)
    .finally(() => { inflight = null; });
  return inflight;
}

async function marketStats({ ttl = CACHE_TTL } = {}) {
  const now = Date.now();
  if (cache.data) {
    const stale = now - cache.at > ttl;
    if (stale) scheduleRefresh();            // 后台刷新，不阻塞调用方
    return { ...cache.data, stale };
  }
  const st = await scheduleRefresh();         // 进程内首次：必须等待
  if (!st) throw new Error('Sina 全市场统计首次获取失败');
  return { ...st, stale: false };
}

module.exports = { industries, marketStats, getText, countFrom, resolveLimits };
