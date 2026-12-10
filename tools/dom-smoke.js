/* ==========================================================================
 * tools/dom-smoke.js — 前端回归冒烟测试（零依赖，直接 node 跑）
 *
 * 为什么需要它：
 *   这套前端是「纯静态 + 无构建」，没有任何编译器帮你检查。改动 app.js 之后，
 *   页面上不会报错的错误才是最危险的 —— 字段名对不上会静默渲染出 undefined、
 *   class 名拼错会静默丢失样式、null 参与算术会静默变成 0。
 *   这个脚本用最小 DOM 桩在 Node 里真实执行 data.js/local.js/live.js/app.js，
 *   喂真实快照 server/data.live.json，逐视图渲染并断言。
 *
 * 用法：
 *   node tools/dom-smoke.js          # 全绿退出码 0
 *   DBG=1 node tools/dom-smoke.js    # 失败时额外打印出错上下文
 *
 * 加数据源字段时的规矩：接口新增/改名，先在此文件里补一条断言，再改前端。
 * ========================================================================== */
'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');

function makeEl(tag) {
  const el = {
    tagName: tag || 'DIV', style: {}, dataset: {}, children: [], _html: '',
    value: '', scrollTop: 0, scrollHeight: 0, disabled: false, id: '', _cls: '',
    classList: {
      _s: new Set(),
      add(...c) { c.forEach(x => this._s.add(x)); el._cls = [...this._s].join(' '); },
      remove(...c) { c.forEach(x => this._s.delete(x)); el._cls = [...this._s].join(' '); },
      toggle(c, f) { const v = f === undefined ? !this._s.has(c) : !!f; v ? this._s.add(c) : this._s.delete(c); el._cls = [...this._s].join(' '); return v; },
      contains(c) { return this._s.has(c) || String(el._cls).split(/\s+/).indexOf(c) >= 0; },
    },
    get className() { return el._cls; },
    set className(v) { el._cls = String(v); el.classList._s = new Set(String(v).split(/\s+/).filter(Boolean)); },
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v); },
    get textContent() { return this._html.replace(/<[^>]*>/g, ' '); },
    set textContent(v) { this._html = String(v); },
    appendChild(c) { this.children.push(c); return c; },
    remove() { },
    addEventListener() { }, removeEventListener() { },
    querySelector() { return makeEl('DIV'); },
    querySelectorAll() { return []; },
    focus() { }, closest() { return null; },
    getAttribute() { return null; }, setAttribute() { },
  };
  return el;
}

const els = {};
const getEl = k => (els[k] || (els[k] = makeEl('DIV')));

const document = {
  readyState: 'complete',
  body: makeEl('BODY'),
  querySelector: sel => getEl(sel),
  querySelectorAll: () => [],
  createElement: t => makeEl(t),
  getElementById: id => getEl('#' + id),
  addEventListener() { },
};

const mem = {};
const localStorage = {
  getItem: k => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: k => { delete mem[k]; },
};

const snapshot = fs.readFileSync(path.join(root, 'server/data.live.json'), 'utf8');
const quoteResp = JSON.stringify({
  ok: true, asked: 4, got: 4,
  quotes: {
    '600519': { code: '600519', name: '贵州茅台', price: 1253.8, changePct: 0.1, prevClose: 1252.5, high: 1260, low: 1245, turnover: 0.2, time: '20260922150000' },
    '300750': { code: '300750', name: '宁德时代', price: 304.63, changePct: 2.53, prevClose: 297.1, high: 306, low: 296, turnover: 1.11, time: '20260922150000' },
    '688008': { code: '688008', name: '澜起科技', price: 221.83, changePct: 5.58, prevClose: 210.1, high: 224, low: 209, turnover: 6.53, time: '20260922150000' },
    '002594': { code: '002594', name: '比亚迪', price: 112.4, changePct: -1.2, prevClose: 113.77, high: 114, low: 111, turnover: 0.9, time: '20260922150000' },
  },
});

const fetchStub = url => Promise.resolve({
  ok: true, status: 200,
  json: () => Promise.resolve(JSON.parse(String(url).startsWith('/api/quote') ? quoteResp : snapshot)),
});

/* CSS 里定义过的类名集合：校验契约是「HTML 用到的 class 必须能在 styles.css 里找到」。
 * 注意 styles.css 里有 .risk-偏高 这类中文类名（CSS 标识符允许非 ASCII），正则要放行。 */
const cssClasses = new Set(
  (fs.readFileSync(path.join(root, 'styles.css'), 'utf8')
    .match(/\.[A-Za-z_\u00a0-\uffff][\w\u00a0-\uffff-]*/g) || []).map(x => x.slice(1))
);

const ctx = {
  addEventListener() { }, dispatchEvent() { },  prompt: () => null, confirm: () => true,
  localStorage, innerWidth: 1400,
  location: { protocol: 'http:', hostname: 'localhost' },
  document, console,
  setTimeout, clearTimeout, setInterval, clearInterval, setImmediate,
  fetch: fetchStub,
  navigator: { serviceWorker: null },
  URLSearchParams,
  CustomEvent: function (t, o) { this.type = t; this.detail = o && o.detail; },
  Promise, Date, JSON, Math, Number, String, Object, Array, isFinite, parseFloat, parseInt,
};
ctx.window = ctx;          // 浏览器里 window.xxx 即全局，这里同样让 window 指向上下文
ctx.globalThis = ctx;
vm.createContext(ctx);

for (const f of ['data.js', 'local.js', 'live.js', 'app.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}

const App = ctx.App;
const Local = ctx.Local;
const results = [];
const chk = (name, cond, extra) => results.push([!!cond, name, extra || '']);

(async () => {
  App.init();
  const ws = getEl('#workspace');
  const topbar = getEl('#topbar');
  const tickerSm = getEl('#tickerSm');
  const offline = getEl('#offlineBar');

  chk('init 不报错', true);

  /* ---- 通过 live.js 施加真实快照 ---- */
  const bundle = JSON.parse(snapshot);
  ctx.__applyLive(bundle);
  await new Promise(r => setTimeout(r, 60));   // 等本地行情 fetch 完成
  /* ---- 顶栏 ---- */
  const tb = topbar.innerHTML;
  chk('顶栏不再有写死日期 06/21', !tb.includes('06/21'));
  chk('顶栏显示实时来源', tb.includes('src-tag on') && tb.includes('实时'));
  chk('顶栏显示更新时刻', /更新 \d{2}:\d{2}:\d{2}/.test(tb));
  chk('顶栏无模拟倍速/重置按钮', !tb.includes('data-act="speed"') && !tb.includes('data-act="reset"'));
  chk('顶栏有刷新按钮', tb.includes('data-act="refresh"'));
  chk('顶栏成交额不显示假 0.00%', !/21,534[\s\S]{0,80}0\.00%/.test(tb));

  /* ---- 窄屏指数条 ---- */
  chk('窄屏指数条已渲染', tickerSm.innerHTML.includes('上证') || tickerSm.innerHTML.includes('ts-breadth'));
  chk('窄屏指数条含涨跌家数', tickerSm.innerHTML.includes('ts-breadth'));

  /* ---- 各视图逐一渲染 ----
   * 判据：不抛错 / 有足够内容 / 不出现 undefined|NaN / 用到的 class 在 CSS 里有定义
   * （样式靠 class 生效。class 名写错或拼进一句话，页面上不会报错，只会静默失去样式） */
  const classUsed = html => [...new Set([].concat(
    ...(html.match(/class="[^"]*"/g) || []).map(m => m.slice(7, -1).split(/\s+/).filter(Boolean))
  ))].filter(c => !cssClasses.has(c));
  const views = ['dashboard', 'screener', 'market', 'watchlist', 'positions', 'review'];
  for (const v of views) {
    App.state.view = v;
    let threw = null;
    try { App.paint(); } catch (e) { threw = e.message; }
    const html = getEl('#workspace').innerHTML;
    chk(`视图 ${v} 渲染不报错`, !threw, threw || '');
    if (threw) continue;
    chk(`视图 ${v} 有实际内容`, html.length > 400, `len=${html.length}`);
    const bad = (html.match(/undefined|NaN/g) || []);
    chk(`视图 ${v} 无 undefined/NaN`, bad.length === 0, bad.slice(0, 3).join(','));
    const miss = classUsed(html);
    chk(`视图 ${v} class 在 CSS 中已定义`, miss.length === 0, miss.slice(0, 6).join(','));
  }

  /* ---- 个股详情视图（从机会池进入） ---- */
  const firstOpp = Object.keys(bundle.STOCKS)[0];
  App.openStock(firstOpp);
  let stockThrew = null;
  try { App.paint(); } catch (e) { stockThrew = e.message; }
  const stockHtml = getEl('#workspace').innerHTML;
  chk('个股详情渲染不报错', !stockThrew, stockThrew || '');
  chk('个股详情无 undefined/NaN', !/undefined|NaN/.test(stockHtml),
    (stockHtml.match(/undefined|NaN/g) || []).slice(0, 3).join(','));
  chk('个股详情 class 在 CSS 中已定义', classUsed(stockHtml).length === 0, classUsed(stockHtml).slice(0, 6).join(','));
  App.state.view = 'dashboard';

  /* ---- 写死的扫描数是否已换真实值 ---- */
  App.state.view = 'dashboard'; App.paint();
  const dash = getEl('#workspace').innerHTML;
  chk('驾驶舱不再写死 5,187', !dash.includes('5,187'));
  chk('驾驶舱显示真实全市场规模 5,566', dash.includes('5,566'));

  /* ---- 空态 ---- */
  App.state.view = 'watchlist'; App.paint();
  chk('自选空态文案正确', getEl('#workspace').innerHTML.includes('还没有自选股'));
  App.state.view = 'positions'; App.paint();
  const posHtml = getEl('#workspace').innerHTML;
  chk('持仓空态文案正确', posHtml.includes('还没有持仓记录'));
  chk('持仓空态不再有假盈亏数据', !posHtml.includes('恒工精密') && !posHtml.includes('光晟能源'));

  /* ---- 载入示例数据后重绘 ---- */
  Local.loadDemo();
  await new Promise(r => setTimeout(r, 60));
  App.paint();
  const demo = getEl('#workspace').innerHTML;
  chk('示例持仓渲染出标的', demo.includes('贵州茅台') && demo.includes('宁德时代'));
  chk('示例持仓算出盈亏', /[+\-]\d+\.\d{2}%/.test(demo));
  chk('示例持仓显示买入理由', demo.includes('回踩月线企稳'));
  chk('持仓有删按钮', demo.includes('data-act="pos-del"'));
  chk('持仓有交易记录卡片', demo.includes('only-narrow') && demo.includes('sc-list'));

  /* ---- 自选载入后 ---- */
  App.state.view = 'watchlist'; App.paint();
  const wl = getEl('#workspace').innerHTML;
  chk('示例自选渲染出 4 只', wl.includes('贵州茅台') && wl.includes('澜起科技') && wl.includes('比亚迪'));
  chk('自选显示行情价格', wl.includes('1253.80') || wl.includes('1253.8'));
  chk('自选显示移除按钮', wl.includes('data-act="watch-del"'));
  chk('自选桌面表格 + 手机卡片都在', wl.includes('only-wide') && wl.includes('only-narrow'));

  /* ---- 录入动作 ---- */
  App.state.forms.watch = true; App.paint();
  chk('自选录入表单已渲染', getEl('#workspace').innerHTML.includes('wlCodes'));
  const added = Local.addWatch(['000001', '600036']);
  chk('可添加自选', added.length === 2, 'added=' + added.length);
  chk('重复添加不重复计入', Local.addWatch(['000001']).length === 0);

  /* ---- AI 参与度 ---- */
  chk('AI 参与度默认取画像值 90', Local.aiLoad(90) === 90);
  Local.setAiLoad(70);
  App.state.view = 'dashboard'; App.paint();
  chk('AI 参与度可改并生效', getEl('#nav').innerHTML.includes('70%'));
  chk('AI 参与度标注为个人设定', getEl('#nav').innerHTML.includes('个人设定'));

  /* ---- 离线提示条 ---- */
  App.state.live = false; App.state.liveTried = true;
  App.paint();
  chk('离线时提示条出现', getEl('#offlineBar').classList.contains('on'));
  chk('离线提示明确说明是示例数据', getEl('#offlineBar').innerHTML.includes('离线示例数据'));
  App.state.live = true; App.paint();
  chk('在线时提示条隐藏', !getEl('#offlineBar').classList.contains('on'));

  /* ---- 持久化 ---- */
  chk('localStorage 已写入', !!mem['atd.local.v1']);

  /* ---- 输出 ---- */
  const bad = results.filter(r => !r[0]);
  results.forEach(([ok, name, extra]) => console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (extra ? '   [' + extra + ']' : '')));
  if (bad.length && process.env.DBG) {
    /* 失败时把出问题的上下文打出来，避免只看到一个断言名 */
    for (const v of ['dashboard', 'market']) {
      App.state.view = v; App.paint();
      const h = getEl('#workspace').innerHTML, re = /undefined|NaN/g;
      let m; while ((m = re.exec(h))) console.log(`[${v}] 上下文 >>>`, h.slice(Math.max(0, m.index - 180), m.index + 60).replace(/\s+/g, ' '));
    }
  }
  console.log('\n合计 ' + results.length + ' 项，失败 ' + bad.length + ' 项');
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); process.exit(2); });
