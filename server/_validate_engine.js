/* 引擎校验：用真实形状的东方财富数据 stub 掉 em，跑通 buildNow→screen→signals
 * 写入临时 LIVE_PATH，不污染生产 data.live.json。
 * 运行：LIVE_PATH=/tmp/validate.json node server/_validate_engine.js
 */
'use strict';
process.env.LIVE_PATH = process.env.LIVE_PATH || require('path').join(__dirname, '_validate.out.json');

const fs = require('fs');
const em = require('./lib/em');
const store = require('./lib/store');

// ---- 真实形状的板块 ----
const SECTORS = [
  { name: '半导体', code: 'BK1036', changePct: 3.21, mainInflow: 42.6 },
  { name: '机器人', code: 'BK1090', changePct: 2.87, mainInflow: 31.2 },
  { name: 'AI算力', code: 'BK1186', changePct: 2.10, mainInflow: 25.4 },
  { name: '消费电子', code: 'BK1037', changePct: 1.45, mainInflow: 12.8 },
  { name: '光伏设备', code: 'BK1031', changePct: -1.02, mainInflow: -8.3 },
  { name: '创新药', code: 'BK1109', changePct: 0.88, mainInflow: 6.1 },
  { name: '国防军工', code: 'BK1042', changePct: 1.12, mainInflow: 9.7 },
  { name: '汽车整车', code: 'BK1029', changePct: -0.55, mainInflow: -3.2 },
];

// ---- 真实形状的全市场快照（含若干应被判定为 opp 的标的） ----
function makeStock(code, name, changePct, mainInflow, turnover, mktcap, sectorName) {
  return {
    secid: (code.startsWith('6') || code.startsWith('9') ? '1.' : '0.') + code,
    code, market: code.startsWith('6') ? 1 : 0, name,
    changePct, amount: Math.round(mktcap * 1e8 * turnover / 100),
    mainInflow, turnover, mktcap, floatcap: mktcap * 0.6,
    pb: 3.2, high: 0, low: 0, open: 0, prevClose: 0, isST: false,
    _sectorHint: sectorName,
  };
}
const ALL = [
  makeStock('300857', '协创数据', 6.32, 3.8, 8.4, 182, 'AI算力'),
  makeStock('688256', '寒武纪', 5.10, 5.2, 6.1, 1420, '半导体'),
  makeStock('002230', '科大讯飞', 4.20, 2.1, 5.3, 980, 'AI算力'),
  makeStock('300750', '宁德时代', 1.05, 1.2, 2.1, 7200, '光伏设备'),
  makeStock('601127', '赛力斯', 3.40, 2.8, 4.0, 1500, '汽车整车'),
  makeStock('688981', '中芯国际', 2.90, 3.0, 3.2, 3100, '半导体'),
  makeStock('300033', '同花顺', -2.10, -1.1, 3.5, 720, '消费电子'),
  makeStock('600519', '贵州茅台', 0.42, 0.6, 0.4, 19800, '消费电子'),
  makeStock('002594', '比亚迪', -1.30, -2.0, 1.8, 6400, '汽车整车'),
  makeStock('300760', '迈瑞医疗', 0.95, 0.8, 1.1, 3400, '创新药'),
];
// 再补一批随机标的，凑出“全市场”体量
for (let i = 0; i < 380; i++) {
  const code = String(600000 + i).padStart(6, '0');
  ALL.push(makeStock(code, '样本' + i, +((Math.random() * 8 - 3).toFixed(2)), +(Math.random() * 2 - 0.6).toFixed(2), +(Math.random() * 6).toFixed(2), +(Math.random() * 500 + 30).toFixed(1), SECTORS[i % SECTORS.length].name));
}

// ---- stub em ----
em.indices = async () => ([
  { code: '000001', name: '上证指数', price: 3210.45, changePct: 0.62, change: 19.6 },
  { code: '399001', name: '深证成指', price: 10120.3, changePct: 0.88, change: 88.2 },
  { code: '399006', name: '创业板指', price: 2050.7, changePct: 1.42, change: 28.7 },
  { code: '000300', name: '沪深300', price: 3780.1, changePct: 0.55, change: 20.7 },
]);
em.sectors = async () => SECTORS;
em.allStocks = async () => ALL;
em.northbound = async () => ({ ok: true, sh: 12.3, sz: 18.7, total: 31.0 });
em.kline = async (code) => {
  // 造一段上行趋势日K，使 MA 多头、支撑可定义
  const bars = []; let close = 20 + (parseInt(code) % 30);
  for (let i = 0; i < 60; i++) { close = +(close * (1 + (Math.random() * 0.02 - 0.006))).toFixed(2); bars.push({ date: '2026-0' + ((i % 9) + 1) + '-' + String((i % 27) + 1).padStart(2, '0'), open: close, high: close * 1.02, low: close * 0.97, close, volume: 1e6, amount: 2e8, amplitude: 3, changePct: 1, change: 0.2, turnover: 3 }); }
  return bars;
};

(async () => {
  const b = await store.buildNow();
  const stocks = b.STOCKS;
  const keys = Object.keys(stocks);
  const statusCount = {};
  keys.forEach(c => { const s = stocks[c].status; statusCount[s] = (statusCount[s] || 0) + 1; });
  console.log('=== ENGINE VALIDATION ===');
  console.log('meta.live        :', b.meta.live, '| source:', b.meta.source, '| totalScanned:', b.meta.totalScanned, '| marketOpen:', b.meta.marketOpen);
  console.log('STOCKS count     :', keys.length, '| status:', JSON.stringify(statusCount));
  console.log('OPP_POOL count   :', (b.OPP_POOL || []).length);
  console.log('MARKET_TIMELINE  :', b.MARKET_TIMELINE.length, '| verdict:', b.MARKET_TIMELINE[0] && b.MARKET_TIMELINE[0].verdict && b.MARKET_TIMELINE[0].verdict.text);
  console.log('SECTORS count    :', b.SECTORS.length, '| top:', b.SECTORS[0] && b.SECTORS[0].name);
  console.log('RADAR_SCRIPT len :', b.RADAR_SCRIPT.length);
  console.log('REVIEW stats     :', JSON.stringify(b.REVIEW.stats));

  // 抽一只 opp 标的检查形状对齐
  const oppCode = keys.find(c => stocks[c].status === 'opp') || keys[0];
  const s = stocks[oppCode];
  console.log('\n=== SAMPLE STOCK:', s.code, s.name, '===');
  console.log('price/prevClose/changePct:', s.price, s.prevClose, s.changePct);
  console.log('status/statusText       :', s.status, s.statusText);
  console.log('sector/oppType/fitsStyle:', s.sector, s.oppType, s.fitsStyle);
  console.log('reasons                 :', JSON.stringify(s.reasons));
  console.log('structure.risk(support) :', s.structure && s.structure.risk);
  console.log('analysis dims           :', s.analysis ? Object.keys(s.analysis) : 'NONE');
  console.log('plan present            :', !!s.plan, '| kline bars:', (s.kline || []).length);

  // 形状契约自检
  const okShape = s && s.code && s.name && typeof s.price === 'number' && s.structure && Array.isArray(s.kline) && s.analysis && s.plan && Array.isArray(s.reasons);
  console.log('\nSHAPE CONTRACT OK:', okShape);
  console.log('wrote ->', store.LIVE_PATH);
})().catch(e => { console.error('VALIDATION FAILED:', e); process.exit(1); });
