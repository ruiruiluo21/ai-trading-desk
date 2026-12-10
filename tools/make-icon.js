/* ==========================================================================
 * tools/make-icon.js — 零依赖生成 A股工作台 APP 图标
 *   产出：icon-192.png / icon-512.png / apple-touch-icon.png(180)
 *   母题：金水色系(深青→柔蓝→银白辉光) + 暖橙上升趋势线 + A股红涨绿跌蜡烛
 *   运行：node tools/make-icon.js
 * ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// ---------- 调色板 ----------
const TOP = [14, 42, 46];     // 深青 #0E2A2E
const MID = [22, 54, 92];     // 柔蓝 #16365C
const BOT = [28, 46, 82];     // 更深的蓝底，避免过亮
const ORANGE = [255, 138, 61];// 暖橙 #FF8A3D（主线）
const RED = [229, 72, 77];    // A股涨 · 红
const GREEN = [45, 190, 120]; // A股跌 · 绿
const SILVER = [225, 234, 244];
const GRID = [255, 255, 255];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

// ---------- PNG 编码（RGBA, 8bit） ----------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const cd = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(cd), 0);
  return Buffer.concat([len, cd, crc]);
}
function encodePNG(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- 画布 ----------
function makeCanvas(size) {
  const buf = Buffer.alloc(size * size * 4);
  return { size, buf };
}
function blend(cv, x, y, c, a) {
  if (x < 0 || y < 0 || x >= cv.size || y >= cv.size || a <= 0) return;
  const i = (y * cv.size + x) * 4;
  const r = cv.buf[i], g = cv.buf[i + 1], b = cv.buf[i + 2];
  cv.buf[i] = r + (c[0] - r) * a;
  cv.buf[i + 1] = g + (c[1] - g) * a;
  cv.buf[i + 2] = b + (c[2] - b) * a;
  cv.buf[i + 3] = 255;
}
function fillBg(cv) {
  const S = cv.size;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // 对角渐变（左上深青 → 右下柔蓝）
    const t = clamp(x / S * 0.45 + y / S * 0.75, 0, 1);
    let col;
    if (t < 0.5) { const u = t / 0.5; col = [lerp(TOP[0], MID[0], u), lerp(TOP[1], MID[1], u), lerp(TOP[2], MID[2], u)]; }
    else { const u = (t - 0.5) / 0.5; col = [lerp(MID[0], BOT[0], u), lerp(MID[1], BOT[1], u), lerp(MID[2], BOT[2], u)]; }
    // 左上银白辉光
    const dx = (x - S * 0.34) / S, dy = (y - S * 0.30) / S;
    const glow = clamp(1 - Math.sqrt(dx * dx + dy * dy) * 2.1, 0, 1) * 0.30;
    col = [lerp(col[0], SILVER[0], glow), lerp(col[1], SILVER[1], glow), lerp(col[2], SILVER[2], glow)];
    const i = (y * S + x) * 4;
    cv.buf[i] = col[0]; cv.buf[i + 1] = col[1]; cv.buf[i + 2] = col[2]; cv.buf[i + 3] = 255;
  }
}
function line(cv, x0, y0, x1, y1, c, width, alpha) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  const r = width / 2;
  while (true) {
    for (let oy = -Math.ceil(r); oy <= Math.ceil(r); oy++)
      for (let ox = -Math.ceil(r); ox <= Math.ceil(r); ox++)
        if (ox * ox + oy * oy <= r * r + 0.5) blend(cv, Math.round(x0) + ox, Math.round(y0) + oy, c, alpha);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
}
function disc(cv, cx, cy, rad, c, alpha) {
  for (let y = -Math.ceil(rad); y <= Math.ceil(rad); y++)
    for (let x = -Math.ceil(rad); x <= Math.ceil(rad); x++)
      if (x * x + y * y <= rad * rad) blend(cv, cx + x, cy + y, c, alpha);
}
function rect(cv, x, y, w, h, c, alpha) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) blend(cv, xx, yy, c, alpha);
}

// ---------- 母题 ----------
function drawMotif(cv) {
  const S = cv.size;
  const px = (nx) => Math.round(nx * S);
  const py = (ny) => Math.round(ny * S);
  // 三条淡淡网格线
  [0.40, 0.58, 0.76].forEach(ny => line(cv, px(0.12), py(ny), px(0.88), py(ny), GRID, S * 0.004, 0.06));

  // 蜡烛：红涨 / 绿跌（A股规范）
  const candle = (nx, top, bot, bodyTop, bodyBot, color) => {
    line(cv, px(nx), py(top), px(nx), py(bot), color, S * 0.012, 0.95); // 影线
    rect(cv, px(nx) - Math.round(S * 0.028), py(bodyTop), Math.round(S * 0.056), py(bodyBot) - py(bodyTop), color, 0.95); // 实体
  };
  candle(0.26, 0.62, 0.80, 0.70, 0.80, RED);   // 红涨
  candle(0.40, 0.66, 0.50, 0.58, 0.66, GREEN); // 绿跌

  // 暖橙上升趋势线（穿过蜡烛上方，向右上）
  const pts = [[0.20, 0.68], [0.36, 0.60], [0.52, 0.52], [0.68, 0.40], [0.82, 0.30]];
  for (let i = 0; i < pts.length - 1; i++) {
    // 外发光
    line(cv, px(pts[i][0]), py(pts[i][1]), px(pts[i + 1][0]), py(pts[i + 1][1]), ORANGE, S * 0.030, 0.18);
    line(cv, px(pts[i][0]), py(pts[i][1]), px(pts[i + 1][0]), py(pts[i + 1][1]), ORANGE, S * 0.014, 0.95);
  }
  // 节点
  pts.forEach(p => disc(cv, px(p[0]), py(p[1]), S * 0.022, SILVER, 1));
  pts.forEach(p => disc(cv, px(p[0]), py(p[1]), S * 0.011, ORANGE, 1));
  // 末端箭头点
  disc(cv, px(pts[pts.length - 1][0]), py(pts[pts.length - 1][1]), S * 0.030, ORANGE, 0.9);
}

function build(size) {
  const cv = makeCanvas(size);
  fillBg(cv);
  drawMotif(cv);
  return encodePNG(size, size, cv.buf);
}

const out = path.join(__dirname, '..');
const jobs = [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]];
for (const [name, s] of jobs) {
  fs.writeFileSync(path.join(out, name), build(s));
  console.log('wrote', name, s + 'x' + s);
}
