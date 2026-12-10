const { TextDecoder } = require('util');

async function get(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeout || 12000);
  try {
    const r = await fetch(url, {
      headers: opts.headers || {},
      signal: ctrl.signal,
    });
    const buf = Buffer.from(await r.arrayBuffer());
    return { ok: r.ok, status: r.status, buf };
  } catch (e) {
    return { err: e.message + (e.cause ? ' | ' + (e.cause.code || e.cause.message) : '') };
  } finally {
    clearTimeout(t);
  }
}

function dec(buf, enc) {
  try { return new TextDecoder(enc || 'utf-8').decode(buf); }
  catch { return buf.toString('utf-8'); }
}

async function probeEastMoney() {
  const out = {};
  // quote
  let r = await get('https://push2.eastmoney.com/api/qt/stock/get?secid=0.300857&fields=f43,f57,f58,f60,f170', { headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://quote.eastmoney.com/' } });
  if (r.err) out.quote = 'ERR ' + r.err;
  else { try { const d = JSON.parse(dec(r.buf)); out.quote = d.data ? `${d.data.f58} ${d.data.f43/1000} ${d.data.f170/100}%` : 'empty'; } catch (e) { out.quote = 'parse-fail ' + dec(r.buf).slice(0, 60); } }
  // kline
  r = await get('https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=0.300857&klt=101&fqt=1&fields1=f1,f2&fields2=f51,f52,f53,f54,f55&beg=0&end=20500101', { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (r.err) out.kline = 'ERR ' + r.err;
  else { try { const d = JSON.parse(dec(r.buf)); out.kline = d.data ? 'rows=' + d.data.klines.length : 'empty'; } catch (e) { out.kline = 'parse-fail'; } }
  // indices
  r = await get('https://push2.eastmoney.com/api/qt/ulist.np/get?fields=f2,f3,f4,f12,f13,f14&secids=1.000001,0.399001,0.399006,1.000300', { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (r.err) out.indices = 'ERR ' + r.err;
  else { try { const d = JSON.parse(dec(r.buf)); out.indices = d.data && d.data.diff ? d.data.diff.map(x => x.f14 + ' ' + x.f3 + '%').join(' | ') : 'empty'; } catch (e) { out.indices = 'parse-fail'; } }
  // sectors
  r = await get('https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=6&fs=m:90+t:2&fields=f12,f13,f14,f3,f62&fid=f62', { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (r.err) out.sectors = 'ERR ' + r.err;
  else { try { const d = JSON.parse(dec(r.buf)); out.sectors = d.data && d.data.diff ? 'top=' + d.data.diff[0].f14 + ' ' + d.data.diff[0].f3 + '%' : 'empty'; } catch (e) { out.sectors = 'parse-fail'; } }
  return out;
}

async function probeTencent() {
  const out = {};
  let r = await get('https://qt.gtimg.cn/q=sh000001,sz300857', { headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://gu.qq.com/' } });
  if (r.err) out.quote = 'ERR ' + r.err;
  else {
    const txt = dec(r.buf, 'gbk');
    out.quote = txt.includes('~') ? 'OK len=' + txt.length + ' sample=' + txt.split(';')[0].slice(0, 80) : 'unexpected: ' + txt.slice(0, 60);
  }
  r = await get('https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh000001,day,,,10,qfq', { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (r.err) out.kline = 'ERR ' + r.err;
  else { try { const d = JSON.parse(dec(r.buf)); const k = d.data && d.data.sh000001 && d.data.sh000001.qfqday; out.kline = k ? 'rows=' + k.length : 'empty keys=' + Object.keys(d.data || {}); } catch (e) { out.kline = 'parse-fail'; } }
  return out;
}

async function probeSina() {
  const out = {};
  let r = await get('https://hq.sinajs.cn/list=sh000001,sz300857', { headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://finance.sina.com.cn' } });
  if (r.err) out.quote = 'ERR ' + r.err;
  else {
    const txt = dec(r.buf, 'gbk');
    out.quote = txt.includes('=') ? 'OK len=' + txt.length + ' sample=' + txt.split('\n')[0].slice(0, 70) : 'unexpected: ' + txt.slice(0, 60);
  }
  return out;
}

async function probeNetease() {
  const out = {};
  let r = await get('https://api.money.126.net/data/feed/0000001,1300857,money.api', { headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://money.163.com/' } });
  if (r.err) out.quote = 'ERR ' + r.err;
  else { try { const d = JSON.parse(dec(r.buf).replace(/^var _rmb=|^_rmb=/, '').replace(/;$/, '')); out.quote = d && d[Object.keys(d)[0]] ? 'OK keys sample=' + JSON.stringify(d[Object.keys(d)[0]]).slice(0, 90) : 'empty'; } catch (e) { out.quote = 'parse-fail ' + dec(r.buf).slice(0, 60); } }
  return out;
}

(async () => {
  console.log('===== 东方财富 EastMoney =====');
  try { console.log(JSON.stringify(await probeEastMoney(), null, 0)); } catch (e) { console.log('FAIL', e.message); }
  console.log('===== 腾讯 Tencent =====');
  try { console.log(JSON.stringify(await probeTencent(), null, 0)); } catch (e) { console.log('FAIL', e.message); }
  console.log('===== 新浪 Sina =====');
  try { console.log(JSON.stringify(await probeSina(), null, 0)); } catch (e) { console.log('FAIL', e.message); }
  console.log('===== 网易 Netease =====');
  try { console.log(JSON.stringify(await probeNetease(), null, 0)); } catch (e) { console.log('FAIL', e.message); }
  process.exit(0);
})();
