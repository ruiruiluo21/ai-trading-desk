/* ==========================================================================
 * signals.js — 规则引擎：用真实数据推断市场周期、生成 AI 市场判断。
 * 纯函数 + 一份快照上下文，便于离线 fixture 测试。
 * ========================================================================== */
'use strict';
const clock = require('./clock');

const CYCLE_STAGES = ['冰点', '修复', '启动', '加速', '高潮', '分歧', '退潮'];

// 各阶段对应的策略要点（静态知识，与 data.js 的 CYCLE_PLAYBOOK 对齐）
const CYCLE_PLAYBOOK = {
  '冰点':   { main: '空仓或极小仓试错，只等新题材破冰。', risk: '地量区易假破位，不抄底。', note: '亏钱效应极致，等待共振信号。' },
  '修复':   { main: '前排超跌反包可低吸，控仓。', risk: '修复不持续，快进快出。', note: '情绪从冰点回暖，择优不追高。' },
  '启动':   { main: '新主线首板/一进二，上仓位。', risk: '确认失败即撤。', note: '赚钱效应打开，聚焦核心。' },
  '加速':   { main: '持仓顺势，去弱留强。', risk: '加速末端不新开仓。', note: '主升浪，但注意高潮临近。' },
  '高潮':   { main: '只卖不买，分批落袋。', risk: '高潮即分歧前夜，防回落。', note: '全面亢奋，风险大于机会。' },
  '分歧':   { main: '去弱留强，等换手回封。', risk: '中位股易天地板。', note: '前排仍强、后排崩，去弱留强。' },
  '退潮':   { main: '空仓避险，管住手。', risk: '退潮期任何反弹都是陷阱。', note: '亏钱效应扩散，等待冰点。' },
};

function mean(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0; }

/* 时段判断统一走 clock（基于北京时间，云端 UTC 容器同样正确） */
const sessionLabel = (now = new Date()) => clock.sessionLabel(now);

/* 推断市场周期阶段
 *
 * 主判断用指数涨幅 + 涨跌停家数（覆盖面广、口径稳定）。
 * ladder 是东财涨停池给出的**空间高度与封板率**，这是单纯看家数看不出的信息：
 *   maxBoards —— 最高连板高度。家数可以靠跟风堆出来，但「谁能连出 6 板」代表的
 *                是资金愿意给空间的意愿，高度断掉往往先于家数萎缩。
 *   sealRate  —— 封板率 = 涨停/(涨停+炸板)。炸板多说明接力意愿弱、分歧大。
 * 为避免把主判断带偏，梯队只做「相邻一档」的上修/下修，不跨档跳。 */
function inferCycle({ indices = [], breadth = {}, sectors = [], ladder = null }) {
  const avgChg = mean(indices.map(i => i.changePct || 0));
  const { limitUp = 0, limitDown = 0, up = 0, down = 0 } = breadth;
  const limitRatio = limitUp / Math.max(limitDown, 1);
  const breadthRatio = up / Math.max(down, 1);
  const leadSector = sectors[0];

  let idx;
  if (avgChg <= -1.2 && limitUp < 25) idx = 0;            // 冰点
  else if (avgChg < 0) idx = 1;                            // 修复（弱势回暖）
  else if (avgChg < 1.2 && limitUp < 50) idx = 2;         // 启动
  else if (avgChg < 2.6 && limitUp < 110) idx = 3;        // 加速
  else if (avgChg >= 2.6 && limitUp >= 110) idx = 4;      // 高潮
  else if (breadthRatio < 1.25 || limitDown > limitUp * 0.6) idx = 5; // 分歧
  else idx = 6;                                            // 退潮（转弱）

  /* ---- 梯队修正（相邻一档） ---- */
  let adjusted = '';
  const L = ladder && ladder.up ? ladder.up : null;
  if (L) {
    const mb = +L.maxBoards || 0;
    const sr = L.sealRate;
    const lu = +L.poolTotal || limitUp;
    if (sr != null && sr < 60 && lu < 50 && idx < 5) {
      idx = Math.min(5, idx + 1);                        // 炸板潮：上修到分歧
      adjusted = `封板率仅 ${sr}%，炸板 ${L.broken || 0} 只`;
    } else if (mb >= 6 && lu >= 80 && idx < 4) {
      idx = Math.min(4, idx + 1);                        // 空间高度打开：上修一档
      adjusted = `出现 ${mb} 板空间高度`;
    } else if (mb <= 2 && lu < 20 && idx > 1) {
      idx = Math.max(1, idx - 1);                        // 无高度无家数：下修一档
      adjusted = `最高仅 ${mb} 板，无空间高度`;
    }
  }

  // 置信度：信号越一致越高
  const conf = Math.min(1, 0.4 + Math.abs(avgChg) / 4 + Math.min(limitRatio, 5) / 10);

  const label = CYCLE_STAGES[idx];
  const ladderText = L
    ? ` · 涨停${L.poolTotal || 0}只${(+L.maxBoards || 0) >= 2 ? `最高${L.maxBoards}板` : ''}` +
      (L.lianbanCount ? `连板${L.lianbanCount}只` : '') +
      (L.sealRate != null ? `封板率${L.sealRate}%` : '')
    : '';
  const summary = `${label}期 · 指数${avgChg >= 0 ? '+' : ''}${avgChg.toFixed(2)}% · 涨跌停 ${limitUp}/${limitDown}` +
    ladderText +
    (leadSector ? ` · 主线 ${leadSector.name} ${leadSector.changePct >= 0 ? '+' : ''}${leadSector.changePct.toFixed(2)}%` : '');

  return {
    idx, label, confidence: +conf.toFixed(2), avgChg: +avgChg.toFixed(2),
    limitRatio: +limitRatio.toFixed(2), summary, adjusted,
  };
}

function toneOf(avgChg, idx) {
  if (idx >= 4) return 'warn';
  if (avgChg > 1) return 'bull';
  if (avgChg < -1) return 'bear';
  return 'neutral';
}

/* 生成 AI 市场判断（对应 MARKET_TIMELINE[0] 的形状，供 app.js 直接消费） */
function buildVerdict(ctx) {
  const { indices = [], breadth = {}, sectors = [], north = { total: 0 }, totalAmount = 0, ladder = null } = ctx;
  const cycle = inferCycle({ indices, breadth, sectors, ladder });
  const now = ctx.now || new Date();
  const session = sessionLabel(now);
  const tone = toneOf(cycle.avgChg, cycle.idx);

  const lead = sectors[0];
  /* 资金口径：板块「主力净流入」没有可靠的公开数据源（东财接口当前不可用、
   * 新浪行业接口只提供成交额），因此统一使用真实成交额，不编造资金数字。 */
  const leadAmt = lead ? ((lead.amount || 0) / 1e8).toFixed(1) : '0';
  const flowText = lead
    ? `资金聚焦「${lead.name}」${lead.changePct >= 0 ? '+' : ''}${lead.changePct.toFixed(2)}%，成交 ${leadAmt} 亿` +
      (lead.leadName ? `，领涨 ${lead.leadName}` : '') +
      (lead.count ? `（${lead.count} 只成分）` : '')
    : '无明显主线';

  const toneWord = { bull: '偏多', bear: '偏空', neutral: '中性', warn: '过热预警' }[tone];
  const text = `今日市场${toneWord}。${cycle.summary}。${flowText}。`;

  const pb = CYCLE_PLAYBOOK[cycle.label];
  return {
    t: 900, len: 0, session, label: cycle.label,
    verdict: {
      tone,
      text,
      cycleIdx: cycle.idx,
      flow: flowText,
      summary: cycle.summary,
      /* 周期判断若被涨停梯队修正过，说明原因（如"封板率仅 52%，炸板 18 只"），
       * 让结论可追溯，而不是黑箱给出一个阶段名。 */
      cycleNote: cycle.adjusted || '',
    },
    strategy: {
      main: pb.main,
      risk: pb.risk,
      note: pb.note,
    },
    indices: indices.map(i => ({ code: i.code, name: i.name, price: i.price, changePct: i.changePct })),
    breadth: {
      up: breadth.up || 0,
      down: breadth.down || 0,
      flat: breadth.flat || 0,
      limitUp: breadth.limitUp || 0,
      limitDown: breadth.limitDown || 0,
      total: breadth.total || 0,                  // 全市场标的数（真实）
      turnover: +(totalAmount / 1e8).toFixed(0),  // 全市场成交额（亿元，真实）
      turnoverChg: null,
      /* 北向资金实时数据自 2024/08 起官方已停止披露，接口恒为 0，
       * 故不再对外提供该字段，前端也不展示，避免展示无效数据。 */
    },
  };
}

module.exports = { CYCLE_STAGES, CYCLE_PLAYBOOK, inferCycle, buildVerdict, sessionLabel, toneOf };
