/* ==========================================================================
 * store.js — 调度 + 落盘
 *
 * 把真实行情、规则引擎、全市场筛选整合成前端可直接消费的
 * data.live.json，并按交易时段定时刷新。
 *
 * 输出结构（与前端 data.js 全局一一对应）：
 *   STOCKS / OPP_POOL / MARKET_TIMELINE / SECTORS / RADAR_SCRIPT / REVIEW
 *   + meta { updatedAt, source, totalScanned, marketOpen }
 * ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const em = require('./em');
const tx = require('./tx');
const sina = require('./sina');
const pool = require('./pool');
const signals = require('./signals');
const screen = require('./screen');
const clock = require('./clock');
const { isTradingNow } = clock;

const LIVE_PATH = process.env.LIVE_PATH || path.join(__dirname, '..', 'data.live.json');
const UNIV_PATH = path.join(__dirname, '..', 'universe.json');

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- 板块（SECTORS）形状对齐 ----------
 * 资金字段说明：新浪行业板块只提供「成交额」，不提供主力净流入，
 * 所以这里统一用成交额（amount，亿元）作为资金关注度指标，不再伪造净流入数字。 */
function buildSectors(secs) {
  return secs.map((s, i) => {
    const amt = +((s.amount || 0) / 1e8).toFixed(1);
    const lead = s.leadName
      ? `，领涨 ${s.leadName}${s.leadChangePct != null ? `（${s.leadChangePct >= 0 ? '+' : ''}${(+s.leadChangePct).toFixed(2)}%）` : ''}`
      : '';
    return {
      name: s.name, code: s.code || null,
      chg: +(+s.changePct).toFixed(2), amount: amt, count: s.count || 0,
      leadName: s.leadName || '',
      leadChangePct: s.leadChangePct != null ? +(+s.leadChangePct).toFixed(2) : null,
      limitUp: s.limitUp || 0,
      chgByPhase: [s.changePct],
      amountByPhase: [amt],
      /* flowByPhase 保留给前端做时段插值用，口径同样是「成交额(亿)」，
       * 展示层统一用 amount 字段与「成交」文案，避免与主力资金混淆。 */
      flowByPhase: [amt],
      limitByPhase: [s.limitUp || 0],
      strength: Math.max(1, 6 - i),
      notes: {
        early: `开盘资金聚焦「${s.name}」，板块 ${s.changePct >= 0 ? '+' : ''}${(+s.changePct).toFixed(2)}%，成交 ${amt} 亿${lead}`,
        mid: `${s.name} 日内${s.changePct >= 0 ? '维持强势' : '转弱'}（${s.count || 0} 只成分），观察后排是否跟上`,
        late: `尾盘看「${s.name}」承接与换手，确认次日延续性`,
      },
    };
  });
}

/* ---------- 雷达事件（RADAR_SCRIPT） ---------- */
function buildRadar(stocks, verdict, secs) {
  const list = [];
  const arr = Object.values(stocks);
  // 市场级
  list.push({
    t: 900, lv: verdict.verdict.tone === 'warn' ? 'risk' : 'attn',
    scope: 'market', target: '市场', code: null,
    text: verdict.verdict.text, toast: false,
  });
  // 主线板块（资金口径统一为真实成交额，不再编造主力净流入）
  if (secs[0]) {
    const lead = secs[0].leadName ? `，领涨 ${secs[0].leadName}` : '';
    const amt = ((secs[0].amount || 0) / 1e8).toFixed(1);
    list.push({
      t: 900, lv: 'attn', scope: 'sector', target: secs[0].name, code: null,
      text: `主线「${secs[0].name}」日内 ${secs[0].changePct >= 0 ? '+' : ''}${secs[0].changePct.toFixed(2)}%，成交 ${amt} 亿${lead}`,
      toast: false,
    });
  }
  // 个股机会（前若干只，前 2 只弹 toast）
  arr.filter(s => s.status === 'opp' || s.status === 'attn')
    .sort((a, b) => b.changePct - a.changePct)
    .slice(0, 8).forEach((s, i) => list.push({
      t: 900, lv: s.status === 'opp' ? 'opp' : 'attn', scope: 'stock',
      target: s.name, code: s.code,
      text: `AI 关注：${s.name}（${s.code}）${s.changePct >= 0 ? '+' : ''}${s.changePct.toFixed(2)}% · ${s.oppType} · 风险位 ${s.structure.risk}`,
      toast: i < 2,
    }));
  // 风险（显著下跌）
  arr.filter(s => s.changePct <= -6).slice(0, 3).forEach(s => list.push({
    t: 900, lv: 'risk', scope: 'stock', target: s.name, code: s.code,
    text: `风险提醒：${s.name} 日内 ${s.changePct.toFixed(2)}%，跌破短期支撑`, toast: false,
  }));
  return list;
}

/* ---------- 复盘（REVIEW）形状对齐 ---------- */
function buildReview(verdict, stocks, stats = {}) {
  const arr = Object.values(stocks);
  const top = arr.filter(s => s.status === 'opp').slice(0, 3);
  const up = arr.filter(s => s.changePct > 0).length;
  const down = arr.length - up;
  return {
    date: clock.cnDateStr(),
    marketSummary: `${verdict.verdict.text} 今日从全市场 ${stats.marketTotal || '—'} 只个股中，筛出 ${arr.length} 只符合「右侧 + 强势 + 风险可定义」条件的标的。`,
    cycleText: `${verdict.label} · ${CYCLE_LABEL[verdict.verdict.cycleIdx] || verdict.label}`,
    stats: [
      { k: '筛选标的', v: String(arr.length), cls: '' },
      { k: '强势(opp)', v: String(arr.filter(s => s.status === 'opp').length), cls: 'up' },
      { k: '上涨/下跌', v: `${up}/${down}`, cls: up >= down ? 'up' : 'down' },
      { k: '市场周期', v: CYCLE_LABEL[verdict.verdict.cycleIdx] || verdict.label, cls: '' },
    ],
    good: [
      '盘前计划明确：只在风险可定义的位置参与，回避左侧抄底。',
      `对 ${top.length} 只右侧突破标的保持了关注，未因单日波动盲目追高。`,
    ],
    improve: [
      '部分标的因风险位偏远（>12%）被暂缓，可设置回踩提醒而不是完全忽略。',
      '盘中若板块退潮，需更快降级持仓。',
    ],
    missed: top.map(s => ({
      name: s.name, code: s.code, reasonTag: s.oppType,
      found: `AI 在 ${s.oppType} 阶段发现 ${s.name}，支撑 ${s.structure.risk} 清晰`,
      action: '—',
      note: `若当时按计划小仓试错，风险位 ${s.structure.risk}，距现价 ${((s.price - parseFloat(s.structure.risk)) / s.price * 100).toFixed(1)}%。`,
      after: `${s.changePct >= 0 ? '+' : ''}${s.changePct.toFixed(2)}%`,
    })),
    /* 行为统计必须基于真实交易记录。此前这里是写死的样例数字（如 14/20），
     * 属于伪统计，已移除；接入你的真实交易记录后再生成真实统计。 */
    patterns: [],
    behaviorSummary: '行为统计需要累计你的真实交易记录后才有意义。当前尚未接入交易记录，因此不做统计、也不给结论——不给假数字。',
    tomorrow: [
      '不预测具体股票。若现有标的回踩支撑不破，按计划确认；若板块退潮，管住手。',
      '把每天的判断与操作记下来，累计到 20 次即可算出你的直觉在哪些维度最准。',
    ],
  };
}
const CYCLE_LABEL = ['冰点', '修复', '启动', '加速', '高潮', '分歧', '退潮'];

/* ---------- 主构建（腾讯实时报价 + 新浪全市场统计/行业板块） ---------- */
async function buildNow() {
  const now = new Date();

  // 1) 指数：腾讯实时 + 当日真实分时（顶部迷你走势线，替换原先的伪随机波形）
  const idx = await tx.indices();
  await Promise.all(idx.map(async i => {
    try {
      const pts = await tx.minute(i.code, { n: 48, asIndex: true });
      i.spark = pts.map(p => p.p);
      i.sparkBase = pts.length ? pts[0].p : i.price;
    } catch { i.spark = []; }
  }));

  // 2) 代码宇宙：内置 seed；东财可用时补全（当前东财不可用则静默跳过，不浪费请求）
  let codes = [];
  try {
    const u = JSON.parse(fs.readFileSync(UNIV_PATH, 'utf8'));
    codes = Array.isArray(u) ? u : (u.codes || []);
  } catch { /* 无 universe 则留空 */ }
  codes = [...new Set(codes.map(String))];
  if (codes.length < 300) {
    try {
      const emAll = await em.allStocks();
      if (emAll.length) {
        codes = [...new Set([...codes, ...emAll.map(x => x.code)])];
        fs.writeFileSync(UNIV_PATH, JSON.stringify({ source: 'eastmoney', updatedAt: now.toISOString(), codes }, null, 0));
        console.log(`[store] universe 已由东财补全为 ${codes.length} 只`);
      }
    } catch { /* 东财不可用则继续用 seed */ }
  }

  // 3) 实时报价：腾讯批量（限流松，高频刷新主源）
  const quotes = await tx.quoteBatch(codes);
  const all = Object.values(quotes).filter(q => q.price > 0);
  if (!all.length) throw new Error('腾讯行情返回为空（疑似网络异常），稍后重试');

  // 4) 板块：优先新浪真实行业分类（49 个行业，含成分家数 / 成交额 / 领涨股）
  let secs = [];
  let sectorSource = 'sina';
  try {
    const inds = await sina.industries();
    if (inds.length >= 20) {
      secs = inds.map(x => ({
        name: x.name, code: x.code, changePct: x.changePct,
        amount: x.amount, count: x.count,
        leadName: x.leadName, leadChangePct: x.leadChangePct,
      }));
    }
  } catch (e) {
    console.warn('[store] 新浪行业板块失败：', e.message);
  }
  if (!secs.length) {
    // 兜底：用个股名关键词聚合成板块。覆盖率有限，仅在新浪不可用时使用。
    sectorSource = 'keyword';
    const secMap = {};
    for (const q of all) {
      const sec = screen.sectorOfName(q.name) || '其他';
      if (!secMap[sec]) secMap[sec] = { name: sec, sum: 0, n: 0, amount: 0 };
      secMap[sec].sum += q.changePct; secMap[sec].n++; secMap[sec].amount += (q.amount || 0);
    }
    secs = Object.values(secMap)
      .filter(s => s.n >= 2)
      .map(s => ({ name: s.name, code: null, changePct: +(s.sum / s.n).toFixed(2), amount: s.amount, count: s.n }))
      .sort((a, b) => b.changePct - a.changePct);
  }
  const topSecs = secs.slice(0, 14);

  // 5) 市场宽度：真实全市场（新浪，约 5500 只）；失败才回退当前样本
  let breadth, totalAmount, breadthSource;
  try {
    const ms = await sina.marketStats();
    breadth = { up: ms.up, down: ms.down, flat: ms.flat, halted: ms.halted || 0, limitUp: ms.limitUp, limitDown: ms.limitDown, total: ms.total };
    totalAmount = ms.amount;
    breadthSource = ms.stale ? 'sina-cache' : 'sina';
  } catch (e) {
    /* 回退：只统计当前样本池。涨跌停仍走「价位粗筛 + 权威价核定」，
     * 不用涨幅阈值，避免降级时给出错误数字。 */
    console.warn('[store] 全市场统计失败，回退样本统计：', e.message);
    const rows = all.map(q => ({
      symbol: tx.prefixOf(q.code), trade: q.price, settlement: q.prevClose,
      changepercent: q.changePct, amount: q.amount || 0,
    }));
    const st = sina.countFrom(rows);
    try { Object.assign(st, await sina.resolveLimits(st.cand)); } catch { /* 忽略 */ }
    breadth = { up: st.up, down: st.down, flat: st.flat, halted: st.halted, limitUp: st.limitUp, limitDown: st.limitDown, total: st.total };
    totalAmount = all.reduce((a, q) => a + (q.amount || 0), 0);
    breadthSource = 'sample';
  }

  /* 6) 涨停/跌停池（东财）：连板梯队、封单额、封板率、封板时间。
   * 这些是逐只报价接口给不出的信息——腾讯能回答"这一只涨停了吗"，
   * 但回答不了"几连板、封单多大、几点封的、炸过板没"。东财历史上连通性
   * 有波动，因此失败一律静默降级：梯队留空，家数仍用第 5 步的自算口径。 */
  let ladderData = null;
  try {
    ladderData = await pool.ladder(now);
    if (ladderData) {
      ladderData.up.ourTotal = breadth.limitUp;      // 自算口径（含 ST），供对照
      ladderData.down.ourTotal = breadth.limitDown;
    }
  } catch (e) {
    console.warn('[store] 东财涨停池不可用，梯队留空：', e.message);
  }

  const verdict = signals.buildVerdict({ indices: idx, breadth, sectors: topSecs, totalAmount, now, ladder: ladderData });

  /* 时间轴刻度：前端时间轴是 A 股日内区间（9:00-15:00）。
   * 盘中用真实北京时间分钟数（630=10:30），收盘后钉在 900(=15:00)，
   * 避免把 21:44 这类盘外时刻塞进日内时间轴；真实时间另由 meta.cnTime 提供。 */
  const cnMin = clock.cnMinutes(now);
  const axisT = cnMin < 9 * 60 ? 9 * 60 : (cnMin > 15 * 60 ? 15 * 60 : cnMin);

  const marketTimeline = [{
    t: axisT, len: 0, session: verdict.session, label: verdict.label,
    verdict: verdict.verdict,
    strategy: verdict.strategy,
    indices: idx.map(i => ({
      code: i.code, name: i.name, value: i.price, chg: i.changePct,
      spark: i.spark || [], sparkBase: i.sparkBase || i.price,
    })),
    breadth: verdict.breadth,
  }];

  const sectorsLive = buildSectors(topSecs);
  const { stocks, oppPool } = await screen.screen({ sectors: topSecs, all, topN: 12 });

  const radar = buildRadar(stocks, verdict, topSecs);
  const review = buildReview(verdict, stocks, { marketTotal: breadth.total });

  const bundle = {
    meta: {
      updatedAt: now.toISOString(),
      cnTime: clock.cnHM(now),
      source: 'tencent',
      sectorSource,
      breadthSource,
      poolSource: ladderData ? `eastmoney:${ladderData.date}` : null,
      marketTotal: breadth.total || 0,
      totalScanned: all.length,
      marketOpen: isTradingNow(now),
      live: true,
    },
    STOCKS: stocks,
    OPP_POOL: oppPool,
    MARKET_TIMELINE: marketTimeline,
    SECTORS: sectorsLive,
    RADAR_SCRIPT: radar,
    REVIEW: review,
    LADDER: ladderData,
  };
  fs.writeFileSync(LIVE_PATH, JSON.stringify(bundle, null, 0));
  return bundle;
}

/* ---------- 定时调度（全部按北京时间判断，云端 UTC 容器同样正确） ---------- */
let lastType = '';
function schedulerTick() {
  const now = new Date();
  const d = clock.cnWeekday(now);
  if (d === 0 || d === 6) { lastType = 'weekend'; return; }
  const t = clock.cnMinutes(now);

  let type = null;
  if (t >= 8 * 60 + 30 && t < 9 * 60 + 15) type = 'pre';          // 盘前计划
  else if (t >= 15 * 60 + 5 && t < 15 * 60 + 45) type = 'close';  // 盘后复盘
  else if (t >= 18 * 60 && t < 18 * 60 + 30) type = 'night';      // 夜间重筛
  // 盘中（9:15-15:00）由下方轮询定时器负责，此处不重复触发

  if (!type) { lastType = 'idle'; return; }
  if (type === lastType) return;                                  // 同一时段只触发一次
  lastType = type;
  console.log(`[store] ${clock.cnHM(now)} 触发刷新 type=${type}`);
  buildNow()
    .then(b => console.log(`[store] 完成：${Object.keys(b.STOCKS).length} 只标的 · 板块源 ${b.meta.sectorSource} · 宽度源 ${b.meta.breadthSource}`))
    .catch(e => console.error('[store] buildNow 失败:', e.message));
}

function start() {
  // 立即构建一次
  buildNow()
    .then(b => console.log(`[store] 初始构建完成：${Object.keys(b.STOCKS).length} 只标的 · 全市场 ${b.meta.marketTotal} 只 · 宽度源 ${b.meta.breadthSource}`))
    .catch(e => console.error('[store] 初始构建失败:', e.message));
  // 关键时点触发（盘前/盘后/夜间）
  setInterval(schedulerTick, 3 * 60 * 1000);
  // 盘中每 3 分钟刷新实时价
  setInterval(() => {
    if (isTradingNow()) buildNow().catch(e => console.error('[store] intra 失败', e.message));
  }, 3 * 60 * 1000);
}

module.exports = { buildNow, start, LIVE_PATH, isTradingNow };
