/* ==========================================================================
 * clock.js — 统一按北京时间计算，不依赖服务器时区
 *
 * 为什么必须这样做：云端容器（Docker / fly.io / Render）默认 TZ=UTC，
 * 若直接用 new Date().getHours() 判断交易时段会 **错 8 小时**，
 * 结果就是自动刷新在错误的时刻触发、页面时段标签也是错的。
 * 这里一律基于 UTC 毫秒 + 8 小时偏移推算，任何时区下结果都正确。
 * ========================================================================== */
'use strict';

const CN_OFFSET = 8 * 60 * 60 * 1000;

const cnDate = (now = new Date()) => new Date(now.getTime() + CN_OFFSET);
const cnMinutes = (now = new Date()) => {
  const d = cnDate(now);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
const cnWeekday = (now = new Date()) => cnDate(now).getUTCDay();
const cnDateStr = (now = new Date()) => cnDate(now).toISOString().slice(0, 10);
const cnHM = (now = new Date()) => {
  const m = cnMinutes(now);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/* 交易时段（含集合竞价 9:15 起）。注意：不含法定节假日判断，节假日会空跑但无害。 */
function isTradingNow(now = new Date()) {
  const d = cnWeekday(now);
  if (d === 0 || d === 6) return false;
  const t = cnMinutes(now);
  return (t >= 9 * 60 + 15 && t <= 11 * 60 + 30) || (t >= 13 * 60 && t <= 15 * 60);
}

function sessionLabel(now = new Date()) {
  const t = cnMinutes(now);
  if (t < 9 * 60 + 15) return '盘前';
  if (t <= 11 * 60 + 30) return '早盘';
  if (t < 13 * 60) return '午间';
  if (t <= 15 * 60) return '午后';
  return '盘后';
}

module.exports = { CN_OFFSET, cnDate, cnMinutes, cnWeekday, cnDateStr, cnHM, isTradingNow, sessionLabel };
