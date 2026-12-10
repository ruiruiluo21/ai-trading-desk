/* ==========================================================================
 * server.js — 常驻 Node 服务
 *   1) 托管 ai-trading-desk 静态前端
 *   2) GET /api/state  → 返回 data.live.json（真实行情快照）
 *   3) GET /api/refresh → 立即重新抓取并构建，返回新快照
 *   4) GET /api/health → 探活
 *
 * 纯内置模块，免 npm 安装。运行：node server/server.js
 * ========================================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const store = require('./lib/store');
const chat = require('./lib/chat');
const tx = require('./lib/tx');

const ROOT = path.join(__dirname, '..');            // ai-trading-desk/
const PORT = process.env.PORT || 8080;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

function sendJson(res, code, obj) {
  const s = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(s);
}

function readBody(req, limit = 64 * 1024) {
  return new Promise(resolve => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > limit) req.destroy(); });
    req.on('end', () => resolve(d));
    req.on('error', () => resolve(d));
  });
}

function serveStatic(req, res) {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  // 防目录穿越
  const fp = path.normalize(path.join(ROOT, p));
  if (!fp.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(fp, (e, d) => {
    if (e) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(fp)] || 'application/octet-stream' });
    res.end(d);
  });
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  try {
    if (url === '/api/health') return sendJson(res, 200, { ok: true, t: Date.now() });
    if (url === '/api/state') {
      if (fs.existsSync(store.LIVE_PATH)) {
        const raw = fs.readFileSync(store.LIVE_PATH, 'utf8');
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(raw);
      } else {
        // 还没有快照，现场构建一个
        const b = await store.buildNow();
        return sendJson(res, 200, b);
      }
      return;
    }
    if (url === '/api/refresh') {
      const b = await store.buildNow();
      return sendJson(res, 200, { ok: true, stocks: Object.keys(b.STOCKS).length, updatedAt: b.meta.updatedAt });
    }
    // 按需报价：自选/持仓里用户自己录入的代码通常不在全市场筛选池内，
    // 需要单独取一次行情，否则这些标的在界面上没有价格。
    if (url === '/api/quote') {
      const qs = new URLSearchParams((req.url.split('?')[1] || ''));
      const codes = [...new Set(String(qs.get('codes') || '')
        .split(',').map(s => s.trim()).filter(s => /^\d{6}$/.test(s)))].slice(0, 80);
      if (!codes.length) return sendJson(res, 400, { ok: false, error: 'codes 为空或格式不正确' });
      try {
        const map = await tx.quoteBatch(codes);
        const out = {};
        for (const code of Object.keys(map)) {
          const q = map[code];
          if (!q || !(q.price > 0)) continue;      // 停牌/退市/取不到的不返回，界面显示「暂无行情」
          out[code] = {
            code, name: q.name, price: q.price, changePct: q.changePct,
            prevClose: q.prevClose, high: q.high, low: q.low,
            turnover: q.turnover, time: q.time,
          };
        }
        return sendJson(res, 200, { ok: true, asked: codes.length, got: Object.keys(out).length, quotes: out });
      } catch (e) {
        return sendJson(res, 502, { ok: false, error: e.message });
      }
    }
    // AI 助手：接真实大模型。未配置 key 时返回 501，前端自动回退本地话术。
    if (url === '/api/chat') {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST only' });
      const raw = await readBody(req);
      let q = '';
      try { q = String((JSON.parse(raw || '{}').q) || ''); } catch { /* 非法 JSON 视为空 */ }
      if (!q.trim()) return sendJson(res, 400, { ok: false, error: '缺少 q' });
      if (!chat.enabled()) return sendJson(res, 501, { ok: false, error: 'NO_KEY', hint: '复制 server/.llm.example.json 为 server/.llm.json 并填入 key' });
      let bundle = null;
      try { bundle = JSON.parse(fs.readFileSync(store.LIVE_PATH, 'utf8')); } catch { /* 无快照则不带上下文 */ }
      try {
        const reply = await chat.chat(q, bundle);
        return sendJson(res, 200, { ok: true, reply });
      } catch (e) {
        return sendJson(res, 502, { ok: false, error: e.message });
      }
    }
    return serveStatic(req, res);
  } catch (e) {
    return sendJson(res, 500, { ok: false, error: e.message });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[server] 监听 http://0.0.0.0:${PORT}`);
  console.log(`[server] 静态根目录：${ROOT}`);
  store.start();
});
