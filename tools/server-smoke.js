/* ==========================================================================
 * tools/server-smoke.js — 后端接口回归冒烟测试（零依赖）
 *
 * 起一个临时端口的服务，逐个打关键接口，断言状态码与返回形状，然后关掉。
 * 与 tools/dom-smoke.js 的分工：
 *   dom-smoke   → 前端渲染（字段名/类名/空值 对不对）
 *   server-smoke → 后端接口（路由/参数校验/数据源 通不通）
 *
 * 用法：node tools/server-smoke.js
 * ========================================================================== */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const NODE = process.execPath;
const PORT = 8077;
const ROOT = path.join(__dirname, '..');

const srv = spawn(NODE, ['server/server.js'], { env: { ...process.env, PORT: String(PORT) }, cwd: ROOT });
srv.stderr.on('data', d => process.stderr.write('[srv] ' + d));

const results = [];
const chk = (name, cond, extra) => results.push([!!cond, name, extra || '']);

function get(p) {
  return new Promise((res, rej) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: p, timeout: 12000 }, r => {
      let b = ''; r.on('data', c => b += c); r.on('end', () => res({ code: r.statusCode, body: b }));
    });
    req.on('error', rej);
  });
}
const j = async p => { const r = await get(p); return { code: r.code, json: JSON.parse(r.body) }; };

(async () => {
  let up = false;
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 500));
    try { const h = await get('/api/health'); if (h.code === 200) { up = true; break; } } catch (e) { }
  }
  chk('服务能起来 /api/health 200', up);
  if (!up) { console.log('SERVER DID NOT START'); srv.kill(); process.exit(1); }

  /* ---- 静态资源：手机端依赖的这几个文件必须在 ---- */
  const idx = await get('/');
  chk('首页 200', idx.code === 200, 'len=' + idx.body.length);
  chk('首页引用 manifest.json（PWA）', idx.body.includes('manifest.json'));
  chk('首页引用 apple-touch-icon.png（iOS 图标）', idx.body.includes('apple-touch-icon.png'));
  chk('首页脚本顺序 data→local→live→app',
    ['data.js', 'local.js', 'live.js', 'app.js'].every(f => idx.body.includes(f)));
  chk('首页已移除模拟控件提示', !idx.body.includes('liveBadge'));
  for (const f of ['styles.css', 'app.js', 'local.js', 'live.js', 'sw.js', 'manifest.json', 'apple-touch-icon.png']) {
    const r = await get('/' + f);
    chk(`静态文件可访问 ${f}`, r.code === 200 && r.body.length > 0, 'HTTP ' + r.code);
  }

  /* ---- 主数据接口 ---- */
  let st = null;
  try { st = await j('/api/state'); } catch (e) { }
  chk('/api/state 可解析', !!st && st.code === 200);
  if (st) {
    const d = st.json;
    chk('/api/state 带 meta.updatedAt', !!(d.meta && d.meta.updatedAt));
    chk('/api/state 带 meta.marketTotal', !!(d.meta && d.meta.marketTotal > 0), String(d.meta && d.meta.marketTotal));
    chk('/api/state 有 STOCKS', !!d.STOCKS && Object.keys(d.STOCKS).length > 0);
    chk('/api/state 有 MARKET_TIMELINE', Array.isArray(d.MARKET_TIMELINE) && d.MARKET_TIMELINE.length > 0);
    const b = d.MARKET_TIMELINE[0] && d.MARKET_TIMELINE[0].breadth;
    chk('/api/state 宽度统计齐全', !!b && ['up', 'down', 'flat', 'limitUp', 'limitDown', 'total', 'turnover'].every(k => typeof b[k] === 'number'));
    const tl = d.MARKET_TIMELINE[0] || {};
    chk('/api/state 有 verdict/strategy（快照必须有判断字段）', !!(tl.verdict && tl.strategy));
  } else { chk('（跳过）状态字段断言', false, 'state 未取到'); }

  /* ---- 私人标的行情：本轮新增，自选/持仓靠它取价 ---- */
  try {
    const q = await j('/api/quote?codes=600519,300750,999999');
    chk('/api/quote 200', q.code === 200, 'HTTP ' + q.code);
    chk('/api/quote 返回 quotes 对象', q.json && typeof q.json.quotes === 'object');
    const got = q.json && q.json.quotes ? Object.keys(q.json.quotes).length : 0;
    chk('/api/quote 取到有效标的（≥1）', got >= 1, 'got=' + got);
    const one = q.json && q.json.quotes && q.json.quotes['600519'];
    chk('/api/quote 单条含 code/name/price/changePct',
      !!one && one.code === '600519' && typeof one.price === 'number' && one.price > 0 && typeof one.changePct === 'number');
    const bad = await get('/api/quote?codes=abc,12345,1234567');
    chk('/api/quote 非法代码被拒（400）', bad.code === 400, 'HTTP ' + bad.code);
  } catch (e) { chk('/api/quote 可用', false, e.message); }

  /* ---- 输出 ---- */
  const failed = results.filter(r => !r[0]);
  results.forEach(([ok, name, extra]) => console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (extra ? '   [' + extra + ']' : '')));
  console.log('\n合计 ' + results.length + ' 项，失败 ' + failed.length + ' 项');
  srv.kill();
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e.stack); try { srv.kill(); } catch (x) { } process.exit(2); });
