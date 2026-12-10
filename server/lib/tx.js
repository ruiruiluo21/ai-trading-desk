/* ==========================================================================
 * tx.js — 腾讯行情公开接口封装（免 token，限流较松，做高频实时刷新主源）
 *
 * 接口：https://qt.gtimg.cn/q=sh600519,sz000001,sh000001,...
 * 返回形如：v_sh600519="1~贵州茅台~600519~1277.96~1275.16~1277.27~...~时间~涨跌~涨跌幅%~最高~最低~..."
 * 以 ~ 分隔，经验索引（split 后 [0] 为前缀标记 "1"）：
 *   [1]名称 [2]代码 [3]当前价 [4]昨收 [5]今开
 *   [7]外盘(手) [8]内盘(手)
 *   [30]时间(yyyyMMddHHmmss) [31]涨跌 [32]涨跌幅% [33]最高 [34]最低
 *   [38]换手率% [39]市盈率(TTM)
 *   [47]涨停价 [48]跌停价 —— 交易所口径，已含 ST/各板块/新股全部规则；
 *        无涨跌幅限制（新股上市首日等）时返回 -1。
 * 指数同样格式（price/涨跌/涨跌幅位置一致）。
 * ========================================================================== */
'use strict';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const BASE = 'https://qt.gtimg.cn/q=';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const prefixOf = (code) => (/^(6|9)/.test(code) ? 'sh' : 'sz') + code;
/* 指数前缀：指数代码只有两类 —— 000xxx=沪市(上证系列)，399xxx=深市。
 * 注意不能复用 prefixOf：000001 既是沪市"上证指数"也是深市"平安银行"，按股票规则会拼错。 */
const indexPrefix = (code) => (code.startsWith('399') ? 'sz' : 'sh') + code;

function parseLine(line) {
  const eq = line.indexOf('=');
  if (eq < 0) return null;
  const key = line.slice(0, eq).replace('v_', '').trim();
  const code = key.slice(2);
  const head = line.slice(eq + 1).trim();
  if (!head.startsWith('"')) return null;
  const val = head.slice(1, head.lastIndexOf('"'));
  if (!val || val === '-') return null;
  const a = val.split('~');
  const num = (i) => { const v = parseFloat(a[i]); return isFinite(v) ? v : 0; };
  const price = num(3), prevClose = num(4);
  const change = num(31), changePct = num(32);
  const outer = num(7) * 100, inner = num(8) * 100; // 手→股
  return {
    code,
    name: a[1] || '',
    price,
    prevClose,
    open: num(5),
    high: num(33),
    low: num(34),
    change,
    changePct,
    turnover: num(38),           // 换手率 %
    pe: num(39),
    time: a[30] || '',
    outer, inner,
    // 主力净流入近似（元）：外盘-内盘 的主动性买盘金额
    mainInflow: ((outer - inner) * price) / 1e8,
    isST: /ST|S\*|退/.test(a[1] || ''),
    isIndex: /^(sh000(001|016|300|688|905|852)|sz399(001|005|006))$/.test(key),
  };
}

/* 批量实时报价：codes 为纯数字代码数组，自动分批（每批 <=80）并加间隔。 */
async function quoteBatch(codes, { batch = 80, gap = 160, timeout = 12000 } = {}) {
  const out = {};
  const list = codes.map(c => (/^(sh|sz)/.test(c) ? c : prefixOf(c)));
  for (let i = 0; i < list.length; i += batch) {
    const chunk = list.slice(i, i + batch);
    const url = BASE + chunk.join(',');
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Referer': 'https://gu.qq.com/' }, signal: ctrl.signal });
      clearTimeout(tid);
      const buf = await res.arrayBuffer();
      const txt = new TextDecoder('gbk').decode(buf); // 腾讯行情为 GBK 编码
      for (const ln of txt.split(';')) {
        const r = parseLine(ln);
        if (r && r.code) out[r.code] = r;
      }
    } catch (e) {
      clearTimeout(tid);
      // 单批失败不致命，继续下一批
    }
    if (i + batch < list.length) await sleep(gap);
  }
  return out;
}

/* 取未解析的原始字段数组（给需要非常规字段的调用方，如涨停价）。返回 { code: [字段...] } */
async function rawBatch(list, { batch = 80, gap = 160, timeout = 12000 } = {}) {
  const out = {};
  for (let i = 0; i < list.length; i += batch) {
    const chunk = list.slice(i, i + batch);
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(BASE + chunk.join(','), { headers: { 'User-Agent': UA, 'Referer': 'https://gu.qq.com/' }, signal: ctrl.signal });
      clearTimeout(tid);
      const txt = new TextDecoder('gbk').decode(await res.arrayBuffer());
      for (const ln of txt.split(';')) {
        const eq = ln.indexOf('=');
        if (eq < 0) continue;
        const key = ln.slice(0, eq).replace('v_', '').trim();
        const head = ln.slice(eq + 1).trim();
        if (!head.startsWith('"')) continue;
        const val = head.slice(1, head.lastIndexOf('"'));
        if (!val || val === '-') continue;
        out[key.slice(2)] = val.split('~');
      }
    } catch { clearTimeout(tid); }
    if (i + batch < list.length) await sleep(gap);
  }
  return out;
}

/* 权威涨/跌停价。用于「涨停/跌停家数」的精确判定——
 * 不要用涨幅阈值猜：各板档位不同（主板 10%/创业科创 20%/北交所 30%），
 * ST 股当前同样按 10% 交易，新股首日无限制，涨停价还四舍五入到分。
 * codes 可传纯代码或带 sh/sz/bj 前缀的完整代码。 */
async function limitInfo(codes, opt = {}) {
  const list = codes.map(c => (/^(sh|sz|bj)/i.test(c) ? c.toLowerCase() : prefixOf(c)));
  const raw = await rawBatch(list, opt);
  const out = {};
  for (const [code, a] of Object.entries(raw)) {
    const num = (i) => { const v = parseFloat(a[i]); return isFinite(v) ? v : 0; };
    out[code] = {
      code,
      name: a[1] || '',
      price: num(3),
      prevClose: num(4),
      changePct: num(32),
      upLimit: num(47),      // -1 = 无涨跌幅限制
      downLimit: num(48),
    };
  }
  return out;
}

/* 指数（四大/六大）实时报价 */
async function indices() {
  const IDX = [
    { code: '000001', name: '上证指数' },
    { code: '399001', name: '深证成指' },
    { code: '399006', name: '创业板指' },
    { code: '000300', name: '沪深300' },
    { code: '399005', name: '中小100' },
    { code: '000688', name: '科创50' },
  ];
  const m = await quoteBatch(IDX.map(x => indexPrefix(x.code)));
  return IDX.map(x => {
    const q = m[x.code];
    return q
      ? { code: x.code, name: x.name, price: q.price, change: q.change, changePct: q.changePct, time: q.time }
      : { code: x.code, name: x.name, price: 0, change: 0, changePct: 0, time: '' };
  });
}

/* 日 K 线（腾讯前复权，限流较松，做 screen 的 K线主源） */
async function kline(code, n = 120) {
  const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${prefixOf(code)},day,,,${n},qfq`;
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Referer': 'https://gu.qq.com/' }, signal: ctrl.signal });
    clearTimeout(tid);
    const txt = await res.text();
    const i = txt.indexOf('{');
    if (i < 0) return [];
    const json = JSON.parse(txt.slice(i));
    const key = prefixOf(code);
    const data = json.data && json.data[key];
    const arr = (data && (data.qfqday || data.day || [])) || [];
    return arr.slice(-n).map(a => ({
      date: a[0],
      open: +a[1], close: +a[2], high: +a[3], low: +a[4],
      volume: +a[5] || 0, amount: 0, amplitude: 0, changePct: 0, change: 0, turnover: 0,
    }));
  } catch (e) {
    clearTimeout(tid);
    return [];
  }
}

/* 当日分时（用于顶部指数的真实迷你走势线，替换原先伪随机的假波形）。
 * asIndex=true 时按指数前缀拼码，避免 000001 被当成平安银行。
 * 返回采样后的 { t, p } 序列；失败返回 []（前端会自适应为不画波形）。 */
async function minute(code, { n = 48, asIndex = false } = {}) {
  const key = asIndex ? indexPrefix(code) : prefixOf(code);
  const url = `https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=${key}`;
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Referer': 'https://gu.qq.com/' }, signal: ctrl.signal });
    clearTimeout(tid);
    const j = JSON.parse(await res.text());
    const d = j.data && j.data[key];
    const arr = (d && d.data && d.data.data) || [];
    const pts = arr
      .map(s => { const a = String(s).split(' '); return { t: a[0], p: +a[1] }; })
      .filter(x => isFinite(x.p) && x.p > 0);
    if (!pts.length) return [];
    if (pts.length <= n) return pts;
    const out = [];
    for (let i = 0; i < n; i++) out.push(pts[Math.round(i * (pts.length - 1) / (n - 1))]);
    return out;
  } catch (e) {
    clearTimeout(tid);
    return [];
  }
}

module.exports = { quoteBatch, indices, kline, minute, limitInfo, rawBatch, prefixOf, indexPrefix, parseLine };
