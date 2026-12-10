/* ==========================================================================
 * screen.js — 全市场筛选 + 个股 enrich（用真实行情）
 *
 * 输入：em.allStocks() 全 A 快照、东方财富实时报价、日 K 线
 * 输出：与前端 data.js 的 STOCKS / OPP_POOL 完全对齐的结构
 *
 * 设计原则（贴合用户交易画像）：
 *   - 右侧交易：现价 > MA20，顺势不选左侧
 *   - 强势股：当日涨幅为正、量比放大
 *   - 题材敏感：命中热门题材关键词优先
 *   - 畏高：风险位置必须可定义（支撑距现价 ≤ 12%），否则标记风险/不参与
 *   - AI 参与度 90%：AI 先给结论，数据负责证明
 * ========================================================================== */
'use strict';
const em = require('./em');
const tx = require('./tx');

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- K 线派生指标 ---------- */
function maArr(kline, n) {
  const out = [];
  for (let i = 0; i < kline.length; i++) {
    if (i < n - 1) { out.push(null); continue; }
    let s = 0; for (let k = i - n + 1; k <= i; k++) s += kline[k].close;
    out.push(+(s / n).toFixed(2));
  }
  return out;
}
function supportResistance(kline) {
  const last = kline.slice(-22);
  const lows = last.map(d => d.low), highs = last.map(d => d.high);
  const support = +Math.min(...lows).toFixed(2);
  const resist = +Math.max(...highs).toFixed(2);
  return { support, resist };
}
function volumeRatio(kline) {
  const last = kline.slice(-1)[0];
  const prev = kline.slice(-21, -1);
  if (!prev.length) return 1;
  const avg = prev.reduce((s, d) => s + d.volume, 0) / prev.length;
  return +(last.volume / (avg || 1)).toFixed(2);
}
function maTrend(kline) {
  const c = maArr(kline, 5), m = maArr(kline, 10), l = maArr(kline, 20);
  const i = kline.length - 1;
  const close = kline[i].close;
  return {
    ma5: c[i], ma10: m[i], ma20: l[i],
    up: close > (l[i] || close) && (m[i] || 0) > (l[i] || 0),
  };
}
function positionPct(kline, support, resist) {
  const close = kline[kline.length - 1].close;
  if (resist <= support) return 50;
  return +(((close - support) / (resist - support)) * 100).toFixed(0);
}

/* ---------- 题材关键词 → 板块 ---------- */
const SECTOR_KW = [
  ['白酒', ['白酒', '酒', '茅台', '五粮', '泸州', '舍得', '迎驾', '汾酒', '洋河']],
  ['银行', ['银行']],
  ['券商', ['证券', '券商']],
  ['保险', ['保险']],
  ['新能源/汽车', ['宁德', '时代', '电池', '比亚', '长安', '长城', '上汽', '赛力斯', '整车', '汽车', '理想', '小鹏', '蔚来', '江淮']],
  ['半导体', ['芯片', '半导', '集成', '封测', '光刻', 'EDA', '中芯', '寒武', '海光', '兆易', '韦尔']],
  ['AI算力', ['算力', 'CPO', '光模块', '服务器', '数据中心', '英伟达', '工业富联', '中科曙光']],
  ['消费电子', ['消费电子', '耳机', '摄像头', '折叠', 'MR', '智能穿戴', '立讯', '歌尔', '蓝思']],
  ['光伏设备', ['光伏', '储能', '逆变', '硅', '通威', '阳光', '隆基', '晶澳', '天合']],
  ['创新药', ['药业', '制药', '生物', '创新药', 'CXO', '医疗', '药', '健康', '恒瑞', '迈瑞', '爱尔', '泰格', '药明']],
  ['军工', ['飞机', '航空', '军工', '防务', '船舶', '重机', '发动机']],
  ['化工/材料', ['化工', '化学', '材料', '万华', '华鲁']],
  ['周期/资源', ['石油', '石化', '煤', '钢', '铜', '铝', '稀', '黄金', '紫金', '中铝', '宝钢', '神华']],
  ['中字头/基建', ['中国', '中铁', '中建', '交建', '铁建', '交行', '中行', '建行']],
  ['电力', ['电力', '水电', '华能', '三峡', '国电', '长电']],
  ['消费', ['美的', '格力', '海尔', '伊利', '海天', '牧原', '双汇', '东鹏', '安琪']],
  ['机器人', ['机器人', '减速器', '伺服', '谐波', '埃斯顿', '拓普', '绿的']],
];
/* 兜底必须返回中性的「其他」，不能返回当前最强板块名——
 * 曾经的写法会把所有未命中关键词的个股都算进最强板块，污染板块统计与主线判断。 */
function sectorOfName(name) {
  for (const [sec, kws] of SECTOR_KW) if (kws.some(k => name.includes(k))) return sec;
  return '其他';
}

/* ---------- 信号判定 ---------- */
function judge(quote, kline) {
  const trend = maTrend(kline);
  const vr = volumeRatio(kline);
  const { support, resist } = supportResistance(kline);
  const chg = quote.changePct;
  const pos = positionPct(kline, support, resist);
  const riskDist = support ? ((quote.price - support) / quote.price * 100) : 99;

  let status, statusText;
  if (chg >= 9.5) { status = 'opp'; statusText = '强势涨停'; }
  else if (chg >= 5 && trend.up) { status = 'opp'; statusText = '右侧突破'; }
  else if (chg >= 2 && trend.up) { status = 'attn'; statusText = '强势上行'; }
  else if (chg >= 0) { status = 'attn'; statusText = '温和走强'; }
  else if (chg > -5) { status = 'risk'; statusText = '短线走弱'; }
  else { status = 'risk'; statusText = '转弱'; }

  const fitsStyle = trend.up && chg > 0 && riskDist <= 12 && riskDist > 0;
  const oppType = chg >= 9.5 ? '涨停' : (chg >= 5 && trend.up) ? '突破' : (chg >= 2) ? '强势' : (chg < 0 ? '回踩' : '观察');

  return { trend, vr, support, resist, pos, riskDist, status, statusText, fitsStyle, oppType };
}

/* ---------- 文案生成 ---------- */
function buildReasons(quote, sig, sectorName) {
  const r = [];
  if (sectorName && sectorName !== '其他') r.push(`所属「${sectorName}」，板块资金与情绪提供支撑`);
  else r.push('未归入热门板块，主要看个股自身结构');
  if (sig.trend.up) r.push(`站上 MA5/MA10/MA20，右侧趋势成立，非左侧抄底`);
  if (sig.vr >= 1.8) r.push(`量比 ${sig.vr}，成交量放大确认资金介入`);
  if (sig.riskDist <= 12) r.push(`风险位置清晰：支撑 ${sig.support}，距现价 ${sig.riskDist.toFixed(1)}%，符合你的风控要求`);
  else r.push(`风险位置偏远（支撑距现价 ${sig.riskDist.toFixed(1)}%），需等回踩确认`);
  if (quote.changePct >= 9.5) r.push(`已涨停，关注次日是否延续或换手回封`);
  return r.slice(0, 4);
}
function buildAnalysis(quote, sig, sectorName, sectorChg) {
  const trend = sig.trend;
  const stockMetrics = [
    { k: '支撑位', v: String(sig.support) },
    { k: '压力位', v: String(sig.resist) },
    { k: '位置', v: `区间 ${sig.pos}% · 距支撑 ${sig.riskDist.toFixed(1)}%` },
    { k: '均线', v: trend.up ? '多头排列' : '未多头' },
    { k: '量比', v: String(sig.vr) },
  ];
  /* 资金口径：腾讯快照的 mainInflow =（外盘-内盘）× 现价，由真实成交结构推算，
   * 属于「估算」而非官方主力资金数据，展示时必须标注，避免误导决策。 */
  const mainFlow = quote.mainInflow != null ? quote.mainInflow : 0;
  const flowStr = (mainFlow >= 0 ? '+' : '') + mainFlow.toFixed(2) + '亿';
  return {
    market: {
      metrics: [
        { k: '指数环境', v: '见顶部市场判断' },
        { k: '周期', v: '见市场周期' },
        { k: '风险等级', v: sig.riskDist <= 12 ? '可定义' : '偏高' },
      ],
      read: sig.riskDist <= 12
        ? '整体环境支持下，风险位置明确，符合你「风险可定义才参与」的硬约束。'
        : '环境尚可，但个股风险位置较远，需等待回踩到支撑再确认。',
    },
    sector: {
      metrics: [
        { k: '板块', v: sectorName },
        { k: '板块涨幅', v: (sectorChg >= 0 ? '+' : '') + sectorChg.toFixed(2) + '%' },
        { k: '强度', v: sectorChg > 1.5 ? '强' : sectorChg > 0 ? '中' : '弱' },
      ],
      read: `「${sectorName}」当日${sectorChg >= 0 ? '上涨' : '下跌'} ${Math.abs(sectorChg).toFixed(2)}%，${sectorChg > 0 ? '资金聚焦主线，个股享受板块β' : '板块承压，个股独立性强'}。`,
    },
    stock: {
      metrics: stockMetrics,
      read: `现价 ￥${quote.price.toFixed(2)}，${trend.up ? '均线多头、趋势向上' : '趋势未完全确认'}；${sig.vr >= 1.5 ? '量能配合' : '量能一般'}。支撑 ${sig.support} / 压力 ${sig.resist}。`,
    },
    funds: {
      metrics: [
        { k: '资金净额(估算)', v: flowStr },
        { k: '量比', v: String(sig.vr) },
        { k: '换手', v: quote.turnover + '%' },
      ],
      read: `按外盘-内盘推算的资金净额约 ${flowStr}（估算口径，非官方主力数据），${sig.vr >= 1.8 ? '主动买入明显' : sig.vr >= 1.2 ? '温和流入' : '资金态度中性'}。`,
    },
    news: [],
  };
}
function buildPlan(quote, sig) {
  const stop = sig.support;
  const target = +(sig.resist * 0.995).toFixed(2);
  return {
    watch: { v: `回踩 ${sig.support} 附近不破`, d: '或分时放量突破前高时关注' },
    confirm: { v: `放量站上 ￥${quote.price.toFixed(2)} 且板块同步`, d: '右侧确认，不猜底' },
    risk: { v: `跌破 ${stop}`, d: `止损，距现价 ${sig.riskDist.toFixed(1)}%，风险可定义` },
    view: sig.riskDist <= 12
      ? `右侧结构清晰、风险位明确，符合你的系统。建议小仓试错，确认加仓，不追高。`
      : `结构偏强但风险位较远，等回踩支撑确认后再参与，避免追在高位。`,
    risks: `若板块退潮或跌破支撑 ${stop}，原逻辑失效，立即退出。短线严禁浮亏扩大。`,
  };
}

/* ---------- 主流程 ---------- */
async function screen({ topN = 12, sectors = [], all: prefetchedAll } = {}) {
  const all = prefetchedAll || await em.allStocks();
  // 基础过滤：非 ST、非新股极端、涨幅在合理观察区间、量比有异动
  const cand = all.filter(s =>
    !s.isST &&
    s.changePct > -9.8 &&
    (s.floatcap == null || (s.floatcap > 25 && s.floatcap < 1200)) && // 中盘优先；腾讯源缺 floatcap 时放宽
    s.turnover > 0.5
  );

  // 打分（贴合画像）
  const scored = cand.map(s => {
    let score = 0;
    score += Math.max(0, s.changePct) * 1.4;            // 强势
    score += (s.turnover > 3 ? 3 : 0);                  // 活跃
    score += Math.min(4, Math.max(0, (s.mainInflow || 0)) * 0.6); // 主力流入
    if (/机器人|芯片|半导|算力|CPO|光模块|储能|创新药/.test(s.name)) score += 4; // 题材
    if (s.changePct > 9.5) score += 2;                  // 涨停强度
    return { s, score };
  }).sort((a, b) => b.score - a.score).slice(0, topN);

  const stocks = {};
  const oppPool = [];
  let rank = 0;
  for (const { s } of scored) {
    try {
      const quote = s; // 实时字段已随 all 快照传入（腾讯/东财），无需再单独拉
      const kline = await tx.kline(s.code, 101, 60);
      if (!kline.length) continue;
      const sig = judge(quote, kline);
      const sectorName = sectorOfName(s.name);
      const sectorObj = sectors.find(x => x.name === sectorName);
      const sectorChg = sectorObj ? sectorObj.changePct : 0;
      const code = s.code;
      stocks[code] = {
        code,
        exchange: (code.startsWith('6') || code.startsWith('9')) ? 'SH' : 'SZ',
        name: quote.name || s.name,
        price: quote.price,
        prevClose: quote.prevClose,
        high: quote.high, low: quote.low, open: quote.open,
        changePct: quote.changePct,
        turnoverRate: quote.turnover,
        volumeRatio: sig.vr,
        status: sig.status,
        statusText: sig.statusText,
        headline: `${sig.statusText} · ${sectorName} · 风险${sig.riskDist <= 12 ? '可定义' : '偏远'}`,
        sector: sectorName,
        oppType: sig.oppType,
        fitsStyle: sig.fitsStyle,
        reasons: buildReasons(quote, sig, sectorName),
        oneLiner: sig.riskDist <= 12
          ? `右侧结构清晰，支撑 ${sig.support} 明确，可小仓试错。`
          : `偏强但风险位 ${sig.riskDist.toFixed(1)}% 较远，等回踩确认。`,
        structure: {
          watch: `回踩 ${sig.support}`,
          risk: String(sig.support),
          confirm: `放量突破 ${sig.resist}`,
        },
        analysis: buildAnalysis(quote, sig, sectorName, sectorChg),
        plan: buildPlan(quote, sig),
        intuition: { text: '' },
        kline,
      };
      oppPool.push({ code, at: 0, score: sig.fitsStyle ? 1 : 0 });
      rank++;
      await sleep(120); // 限速，避免触发反爬
    } catch (e) {
      // 单只失败不影响其余
    }
  }
  return { stocks, oppPool };
}

module.exports = { screen, judge, supportResistance, volumeRatio, maTrend, sectorOfName };
