/* ==========================================================================
 * live.js — 前端真实数据接入层
 *
 * 职责：
 *   1. 拉取 /api/state（后端产出的 data.live.json 真实行情快照）
 *   2. 成功 → 覆盖 data.js 的全局数据，进入「实时模式」
 *      （playing=false，不跑模拟引擎；雷达直接展示今日真实事件）
 *   3. 失败 → 不动。此时顶栏显示「未取到行情」，不会让一份假行情自己动起来。
 *      页面上任何数字都带来源标记，不猜。
 *   4. 每 60s 轮询刷新（仅页面可见时），实现「每天自动刷新真实数据」
 *
 * 加载顺序（index.html）：data.js → local.js → live.js → app.js
 * ========================================================================== */
(function () {
  'use strict';

  // 后端产出的键 → 对应的前端全局名
  // LADDER：东财涨停池（连板梯队/封单/封板率）。后端取不到时为 null，
  // 前端据此显示「数据源未取到」而不是旧数据，避免用过期梯队判断情绪。
  const KEYS = ['STOCKS', 'SECTORS', 'MARKET_TIMELINE', 'RADAR_SCRIPT', 'REVIEW', 'OPP_POOL', 'LADDER'];

  function applyLive(bundle) {
    if (!bundle || !window.App) return;
    KEYS.forEach(k => { if (k in bundle) window[k] = bundle[k]; });
    const App = window.App, st = App.state;
    st.live = true;
    st.liveTried = true;
    /* meta 带着「最后一次取数时间 / 全市场标的数 / 各数据源」——
     * 顶栏的日期与「AI 已扫描」都从这里取，不再写死常量。 */
    st.meta = bundle.meta || null;
    // 时间轴跟随真实北京时间（后端给的是当日分钟数：630=10:30、900=15:00）
    const tl = bundle.MARKET_TIMELINE && bundle.MARKET_TIMELINE[0];
    st.simTime = tl && typeof tl.t === 'number' ? tl.t : 900;
    if (tl) st.phase = tl;
    if (Array.isArray(bundle.RADAR_SCRIPT)) {
      st.events = bundle.RADAR_SCRIPT.map(e => ({ ...e, fresh: false }));
      st.firedIdx = bundle.RADAR_SCRIPT.length;
    }
    /* 注意：这里不再过滤自选/持仓。
     * 以前的做法是「不在实时快照里就丢掉」，结果两份数据零重合 → 页面变空表，
     * 用户自己录入的标的反而被扔掉。现在改由 local.js 单独取行情（/api/quote）。 */
    App.go(st.view || 'dashboard');
    if (window.Local) Local.fetchQuotes(true);
  }

  async function refresh() {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const bundle = await res.json();
      applyLive(bundle);
      return bundle;
    } catch (e) {
      // 拉不到真实数据：保持现状并如实告知，不报错打断用户
      console.warn('[live] 未获取到实时行情：', e.message);
      const App = window.App;
      if (App && !App.state.live) {
        App.state.liveTried = true;      // 让页面显示「离线示例数据，不要用于决策」
        if (App.paint) App.paint();
      }
      return null;
    }
  }

  // 暴露给 app.js（顶栏「刷新」按钮调用）
  window.__liveRefresh = refresh;
  window.__applyLive = applyLive;

  // 首拉（DOMContentLoaded 后 app.js 已 init；此处异步到达后覆盖）
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    refresh();
  } else {
    document.addEventListener('DOMContentLoaded', () => refresh());
  }

  // 每 60s 轮询（仅可见时，省流量）
  setInterval(() => {
    if (document.visibilityState === 'visible') refresh();
  }, 60000);
})();
