/* ==========================================================================
   AI Trading Desk — Application
   AI 先给结论，数据负责证明结论。
   ========================================================================== */

/* ---------- 盘中价格路径（真实场景由 tick / 分时接口驱动） ---------- */
const INTRADAY = {
  '300857': [[565,0],[575,2.10],[583,3.40],[611,5.20],[645,8.10],[680,8.60],[795,7.90],[845,6.80],[862,6.40],[900,7.24]],
  '688521': [[565,0],[575,0.60],[615,1.20],[645,1.60],[680,1.90],[795,2.40],[822,3.20],[836,4.10],[862,4.80],[900,5.16]],
  '300458': [[565,0],[575,4.50],[615,7.20],[645,9.99],[680,9.99],[795,8.60],[845,9.99],[900,9.99]],
  '301062': [[565,0],[575,1.80],[615,3.20],[645,4.90],[680,5.80],[795,5.20],[845,5.00],[900,5.53]],
  '605116': [[565,0],[575,-0.40],[615,-0.90],[645,-1.20],[680,-1.60],[795,-2.40],[806,-3.10],[845,-3.60],[900,-3.80]],
  '002036': [[565,0],[575,0.30],[615,0.90],[645,1.10],[680,0.80],[795,0.50],[845,0.30],[900,0.67]],
  '002576': [[565,0],[575,-1.20],[615,-2.40],[645,-3.10],[680,-3.60],[795,-4.20],[845,-4.70],[900,-4.98]]
};

/* ---------- 机会发现时间（AI 扫描到的时刻） ----------
 * 用 var 声明，真实数据模式（live.js）会用全市场筛选结果整体覆盖它。 */
var OPP_POOL = [
  { code: '300857', at: 611 },
  { code: '688521', at: 836 }
];

/* ---------- 直觉拆解补充维度 ---------- */
const DIM_EXTRA = {
  '300857': { shape: { v: '下跌 → 缩量止跌 → 放量反转', s: 'sup' }, pos: { v: '60日振幅中位，非极端高位', s: 'sup' } },
  '688521': { shape: { v: '30日横盘平台突破首日', s: 'sup' }, pos: { v: '平台上沿附近，位置健康', s: 'sup' } },
  '300458': { shape: { v: '连续4日加速，无有效回踩', s: 'con' }, pos: { v: '偏离MA20 +37%，极端高位', s: 'con' } },
  '301062': { shape: { v: '突破后沿5日线稳步上行', s: 'sup' }, pos: { v: '中位偏上，结构完好', s: 'neu' } },
  '605116': { shape: { v: '止跌形态破坏，缩量新低', s: 'con' }, pos: { v: '运行于所有均线下方', s: 'con' } },
  '002036': { shape: { v: '均线缠绕，无趋势', s: 'neu' }, pos: { v: '平台中部，方向未选择', s: 'neu' } },
  '002576': { shape: { v: '连续下跌，无止跌信号', s: 'con' }, pos: { v: '创阶段新低', s: 'con' } }
};

/* ---------- Icons ---------- */
const I = {
  gauge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 14a2 2 0 100-4 2 2 0 000 4z"/><path d="M13.4 12.6L18 8"/><path d="M3.5 18a9 9 0 1117 0"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 20h18"/><path d="M6 16V9"/><path d="M11 16V5"/><path d="M16 16v-5"/><path d="M21 16v-9"/></svg>',
  ladder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 19h4v-5H3z"/><path d="M9 19h4v-9H9z"/><path d="M15 19h4V5h-4z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 4l2.4 5 5.6.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.6-.8z"/></svg>',
  bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V6a3 3 0 016 0v2"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 5a2 2 0 012-2h13v18H6a2 2 0 01-2-2z"/><path d="M8 7h8M8 11h6"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M20 15a3 3 0 01-3 3H8l-4 3V6a3 3 0 013-3h10a3 3 0 013 3z"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 3l1.6 5.2L19 10l-5.4 1.8L12 17l-1.6-5.2L5 10l5.4-1.8z"/></svg>',
  radar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l6-4"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M7 4l12 8-12 8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M8 4v16M16 4v16"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 12a9 9 0 1015.5-6.2"/><path d="M20 3v6h-6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 9l6 6 6-6"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M14 6l-6 6 6 6"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M10 6l6 6-6 6"/></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/></svg>',
  bulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 00-3.5 10.9V16h7v-2.1A6 6 0 0012 3z"/></svg>',
  brain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M9 4a3 3 0 00-3 3 3 3 0 00-1 5.8V16a3 3 0 003 3h1V4z"/><path d="M15 4a3 3 0 013 3 3 3 0 011 5.8V16a3 3 0 01-3 3h-1V4z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 12.5l5 5L20 6.5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 12l16-8-6 8 6 8z"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 5v14M5 12h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 7h16M9 7V5h6v2"/><path d="M6 7l1 13h10l1-13"/></svg>'
};

/* ==========================================================================
   App
   ========================================================================== */
const App = (function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  const state = {
    view: 'dashboard',
    prevView: 'dashboard',   // 「返回」要回到你来的那一页，而不是一律回驾驶舱
    stockCode: null,
    simTime: 565,
    /* 数据是真实拉取的：取不到就如实显示「未取到行情」，
     * 不再让一个假的分时行情自己动起来（那会让人误以为在看实盘）。
     * 原先的模拟播放/倍速字段已随模拟引擎一并移除。 */
    meta: null,            // 后端快照元信息（更新时间、全市场规模、数据源）
    events: [],
    firedIdx: 0,
    radarFilter: 'all',
    chatOpen: false,
    chatLog: [],
    layers: { l2: false, l3: false, l1: false },
    decisions: {},
    intuitions: {},
    judgments: {},
    screener: { types: OPP_TYPES.reduce((a, t) => (a[t.key] = t.on, a), {}), styleFilter: true },
    forms: {},             // 录入表单展开状态：{ watch:false, pos:false, trade:false }
    navOpen: false,
    radarOpen: false,
    toastSeq: 0,
    tf: '1d',
    phase: MARKET_TIMELINE[0],
    cyclePeek: null,
    live: false,
    liveTried: false       // 是否已尝试过拉取实时数据（用于区分「加载中」与「确实取不到」）
  };

  /* ---------------- helpers ---------------- */
  const pad = n => String(n).padStart(2, '0');
  const fmtTime = m => `${pad(Math.floor(m / 60))}:${pad(Math.round(m % 60))}`;
  const sign = v => (v > 0 ? '+' : '');
  const cls = v => (v > 0.0001 ? 'up' : v < -0.0001 ? 'down' : 'flat');
  const pct = v => `${sign(v)}${v.toFixed(2)}%`;
  const lerp = (a, b, f) => a + (b - a) * f;
/* 可空插值：任一端口径缺失时整体保持「无数据」。
 * 注意不能用 lerp —— a + (b-a)*f 在 a=null 时得到 null+0 = 0，
 * 会把「没有昨日成交额」悄悄变成「与昨日持平 0.00%」。 */
const lerpN = (a, b, f) => (a == null || b == null ? null : a + (b - a) * f);

  /* ---------------- 真实数据口径 ----------------
   * 日期与全市场规模一律取「后端快照」，不再写死常量。
   * 快照缺失（离线首屏）时返回 null，界面显示占位符而不是编一个数字出来。 */
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  function snapshotDate() {
    const d = state.meta && state.meta.updatedAt ? new Date(state.meta.updatedAt) : null;
    if (!d || isNaN(d.getTime())) return null;
    return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${WEEK[d.getDay()]}`;
  }
  function snapshotClock() {
    const d = state.meta && state.meta.updatedAt ? new Date(state.meta.updatedAt) : null;
    if (!d || isNaN(d.getTime())) return null;
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  /* 全市场标的数（含停牌）：优先取快照 meta，其次取宽度统计 */
  function marketTotal() {
    if (state.meta && state.meta.marketTotal) return state.meta.marketTotal;
    const b = marketNow().breadth;
    return b.total || null;
  }
  const fmtCount = n => (n == null ? '—' : Number(n).toLocaleString('en-US'));

  /* AI 参与度是「个人设定」而非系统测量值：默认取画像里的申明值，允许自己改并本地留存 */
  function aiLoadPct() {
    const fallback = Math.round((USER_PROFILE.aiInvolvement || 0) * 100);
    return Local.aiLoad(fallback);
  }

  function phasePos() {
    const t = state.simTime, TL = MARKET_TIMELINE;
    if (t <= TL[0].t) return { i: 0, j: 0, f: 0 };
    for (let k = 0; k < TL.length - 1; k++)
      if (t >= TL[k].t && t < TL[k + 1].t)
        return { i: k, j: k + 1, f: (t - TL[k].t) / (TL[k + 1].t - TL[k].t) };
    return { i: TL.length - 1, j: TL.length - 1, f: 0 };
  }

  function pathAt(points, t) {
    if (t <= points[0][0]) return points[0][1];
    for (let k = 0; k < points.length - 1; k++)
      if (t >= points[k][0] && t < points[k + 1][0]) {
        const f = (t - points[k][0]) / (points[k + 1][0] - points[k][0]);
        return lerp(points[k][1], points[k + 1][1], f);
      }
    return points[points.length - 1][1];
  }

  function marketNow() {
    const { i, j, f } = phasePos();
    const A = MARKET_TIMELINE[i], B = MARKET_TIMELINE[j];
    return {
      phase: A,
      indices: A.indices.map((x, n) => ({ ...x, value: lerp(x.value, B.indices[n].value, f), chg: lerp(x.chg, B.indices[n].chg, f) })),
      breadth: {
        up: Math.round(lerp(A.breadth.up, B.breadth.up, f)),
        down: Math.round(lerp(A.breadth.down, B.breadth.down, f)),
        flat: Math.round(lerp(A.breadth.flat || 0, B.breadth.flat || 0, f)),
        limitUp: Math.round(lerp(A.breadth.limitUp, B.breadth.limitUp, f)),
        limitDown: Math.round(lerp(A.breadth.limitDown, B.breadth.limitDown, f)),
        turnover: Math.round(lerp(A.breadth.turnover, B.breadth.turnover, f)),
        turnoverChg: lerpN(A.breadth.turnoverChg, B.breadth.turnoverChg, f),
        total: Math.round(lerp(A.breadth.total || 0, B.breadth.total || 0, f))
      }
    };
  }

  function sectorsNow() {
    const { i, j, f } = phasePos();
    const group = i <= 2 ? 'early' : i <= 5 ? 'mid' : 'late';
    return SECTORS.map(s => ({
      ...s,
      chg: lerp(s.chgByPhase[i], s.chgByPhase[j], f),
      flow: lerp(s.flowByPhase[i], s.flowByPhase[j], f),
      limitUp: Math.round(lerp(s.limitByPhase[i], s.limitByPhase[j], f)),
      note: s.notes[group]
    })).sort((a, b) => b.chg - a.chg);
  }

  function syncStocks() {
    Object.keys(STOCKS).forEach(code => {
      const s = STOCKS[code], p = INTRADAY[code];
      if (!p) return;
      const chg = pathAt(p, state.simTime);
      s.changePct = chg;
      s.price = +(s.prevClose * (1 + chg / 100)).toFixed(2);
      s.high = Math.max(s.high, s.price);
      s.low = Math.min(s.low, s.price);
      if (s.kline && s.kline.length) {
        const last = s.kline[s.kline.length - 1];
        last.close = s.price;
        last.high = Math.max(last.high, s.price);
        last.low = Math.min(last.low, s.price);
      }
    });
  }

  function getOpportunities() {
    return OPP_POOL.filter(o => state.simTime >= o.at).map(o => STOCKS[o.code]);
  }

  function sectorOf(name) { return sectorsNow().find(s => s.name === name); }
  function sectorRank(name) { return sectorsNow().findIndex(s => s.name === name) + 1; }

  /* ==========================================================================
     Navigation
     ========================================================================== */
  const NAV = [
    { view: 'dashboard', label: 'AI驾驶舱', icon: 'gauge' },
    { view: 'screener', label: 'AI选股', icon: 'search' },
    { view: 'market', label: '市场', icon: 'chart' },
    { view: 'watchlist', label: '自选', icon: 'star' },
    { view: 'positions', label: '我的持仓', icon: 'bag' },
    { view: 'review', label: '交易复盘', icon: 'book' }
  ];

  const VIEW_LABEL = {
    dashboard: '驾驶舱', screener: '选股', market: '市场',
    watchlist: '自选', positions: '持仓', review: '复盘',
  };

  function renderNav() {
    const opps = getOpportunities().length;
    const wl = Local.all().watchlist.length;
    const pos = Local.all().positions.length;
    return `
      <div class="brand">
        <div class="brand-mark"><span></span></div>
        <div>
          <div class="brand-name">AI Trading Desk</div>
          <div class="brand-sub">A股智能交易驾驶舱</div>
        </div>
      </div>
      <div class="nav-scroll">
        <div class="nav-group">
          <div class="nav-label">工作区</div>
          ${NAV.map(n => `
            <button class="nav-item ${state.view === n.view || (n.view === 'dashboard' && state.view === 'stock') ? 'active' : ''}" data-act="nav" data-view="${n.view}">
              ${I[n.icon]}<span>${n.label}</span>
              ${n.view === 'screener' && opps ? `<span class="nav-badge">${opps}</span>` : ''}
              ${n.view === 'watchlist' && wl ? `<span class="nav-badge">${wl}</span>` : ''}
              ${n.view === 'positions' && pos ? `<span class="nav-badge">${pos}</span>` : ''}
            </button>`).join('')}
        </div>
        <div class="nav-group">
          <div class="nav-label">AI</div>
          <button class="nav-item" data-act="chat-toggle">${I.chat}<span>AI助手</span></button>
          <button class="nav-item mobile-only" data-act="radar-toggle">${I.radar}<span>实时雷达</span></button>
        </div>
      </div>
      <div class="nav-foot">
        <div class="persona">
          <div class="persona-av">${USER_PROFILE.initial}</div>
          <div>
            <div class="persona-name">${USER_PROFILE.name}</div>
            <div class="persona-tag">短线 · 右侧交易 · 强势股</div>
          </div>
        </div>
        <button class="ai-load" data-act="ai-load" title="点击修改 AI 参与度">
          <div class="ai-load-top">
            <span>AI 参与度 <em>个人设定</em></span>
            <span class="num">${aiLoadPct()}%</span>
          </div>
          <div class="ai-load-bar"><i style="width:${aiLoadPct()}%"></i></div>
        </button>
        <button class="nav-clear" data-act="data-clear">清空本机数据</button>
      </div>`;
  }

  /* 移动端底部工作台标签栏（补上「自选」，此前手机上只能开抽屉才能进） */
  const TABS = [
    { view: 'dashboard', label: '驾驶舱', icon: 'gauge' },
    { view: 'screener', label: '选股', icon: 'search' },
    { view: 'market', label: '市场', icon: 'chart' },
    { view: 'watchlist', label: '自选', icon: 'star' },
    { view: 'positions', label: '持仓', icon: 'bag' },
    { view: 'review', label: '复盘', icon: 'book' },
  ];
  function renderTabBar() {
    const active = v => (state.view === v) || (v === 'dashboard' && state.view === 'stock');
    return `<div class="tabbar-inner">${TABS.map(t => `
      <button class="tab ${active(t.view) ? 'on' : ''}" data-act="tab" data-view="${t.view}">
        ${I[t.icon]}<span>${t.label}</span>
      </button>`).join('')}</div>`;
  }

  /* ==========================================================================
     Top market status bar
     ========================================================================== */
  /* 指数迷你走势线：用后端返回的当日真实分时（spark）绘制。
   * 原先这里是用 seededRand 生成的伪随机波形，视觉上像分时走势其实毫无依据，
   * 属于误导性视觉，现已替换为真实数据；没有分时数据时干脆不画线。 */
  function sparkPath(spark, base) {
    if (!Array.isArray(spark) || spark.length < 2) return '';
    const b = base || spark[0];
    const dev = Math.max(...spark.map(p => Math.abs(p - b))) || (Math.abs(b) * 0.001) || 1;
    return spark.map((p, i) => {
      const x = i * 34 / (spark.length - 1);
      const y = 6 - ((p - b) / dev) * 5;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${Math.max(0.5, Math.min(11.5, y)).toFixed(2)}`;
    }).join(' ');
  }

  function renderTopbar() {
    const m = marketNow(), b = m.breadth;
    const closed = state.simTime >= 900;
    const sDate = snapshotDate(), sClock = snapshotClock();
    const live = state.live && !!state.meta;
    return `
      <button class="icon-btn mobile-only" data-act="nav-toggle">${I.menu}</button>
      <div class="clock">
        <div class="clock-time">${fmtTime(state.simTime)}</div>
        <div class="clock-meta" title="行情最后一次取数时间">${sDate || '日期待取'}</div>
        <span class="session ${closed ? '' : 'live'}">${closed ? '已收盘' : m.phase.session}</span>
      </div>
      <div class="ticker">
        ${m.indices.map((x, n) => `
          <div class="tick">
            <span class="tick-name">${x.name}</span>
            <span class="tick-val num ${cls(x.chg)}">${x.value.toFixed(2)}</span>
            <span class="tick-chg num ${cls(x.chg)}">${pct(x.chg)}</span>
            <svg class="tick-spark" viewBox="0 0 34 12" preserveAspectRatio="none">
              <path d="${sparkPath(x.spark, x.sparkBase)}" fill="none" stroke="${x.chg > 0 ? '#e8575f' : '#23b37e'}" stroke-width="1"/>
            </svg>
          </div>`).join('')}
      </div>
      <div class="breadth">
        <div class="br-item"><div class="br-k">涨 / 跌</div><div class="br-v"><span class="up">${b.up}</span><span class="muted2"> / </span><span class="down">${b.down}</span></div></div>
        <div class="br-item"><div class="br-k">涨停 / 跌停</div><div class="br-v"><span class="up">${b.limitUp}</span><span class="muted2"> / </span><span class="down">${b.limitDown}</span></div></div>
        <div class="br-item"><div class="br-k">成交额(亿)</div><div class="br-v">${(b.turnover || 0).toLocaleString()}${b.turnoverChg == null
        ? ''   /* 没有昨日成交额数据时不显示涨跌幅——显示 0.00% 会被误读成「与昨日持平」 */
        : `<span class="muted2" style="font-size:10px"> ${pct(b.turnoverChg)}</span>`}</div></div>
        <div class="br-item"><div class="br-k">全市场</div><div class="br-v">${(b.total || 0).toLocaleString()} <span class="muted2" style="font-size:10px">只</span></div></div>
      </div>
      <div class="sim">
        <button class="icon-btn mobile-only" data-act="radar-toggle" title="AI雷达">${I.radar}</button>
        <span class="src-tag ${live ? 'on' : 'off'}" title="${live
        ? '数据来自实时行情接口（腾讯 / 新浪 / 东财）'
        : '尚未取到实时行情——请确认电脑上的服务窗口是否开着'}">${live ? '实时' : '未取到行情'}</span>
        <span class="stamp num">${live && sClock ? '更新 ' + sClock : ''}</span>
        <button class="btn btn-sm" data-act="refresh" title="重新拉取行情">${I.reset}<span class="btn-txt">刷新</span></button>
      </div>`;
  }

  /* 窄屏专用：指数 + 涨跌家数横向滚动条。
   * 桌面由顶栏 .ticker 承担，但手机上顶栏放不下（宽度不够，原来干脆整条隐藏），
   * 于是手机反而看不到上证/深证/创业板 —— 这里补回来。 */
  function renderTickerSm() {
    const m = marketNow(), b = m.breadth;
    return `
      <div class="ts-breadth">
        <span><b class="up">${b.up}</b>涨</span>
        <span><b class="down">${b.down}</b>跌</span>
        <span><b class="up">${b.limitUp}</b>涨停</span>
        <span><b class="down">${b.limitDown}</b>跌停</span>
      </div>
      ${m.indices.map(x => `
        <div class="tick">
          <span class="tick-name">${x.name}</span>
          <span class="tick-val num ${cls(x.chg)}">${x.value.toFixed(2)}</span>
          <span class="tick-chg num ${cls(x.chg)}">${pct(x.chg)}</span>
        </div>`).join('')}`;
  }

  /* ==========================================================================
     Shared components
     ========================================================================== */
  function cycleBar(activeIdx, peek) {
    const idx = peek === null || peek === undefined ? activeIdx : peek;
    const pb = CYCLE_PLAYBOOK[CYCLE_STAGES[idx]];
    return `
      <div class="cycle-bar">
        ${CYCLE_STAGES.map((s, i) => `
          <div class="cyc ${i === activeIdx ? 'current' : i < activeIdx ? 'past' : ''}" data-act="cycle" data-idx="${i}">
            <div class="cyc-name">${s}</div>
            <div class="cyc-idx">${pad(i + 1)}</div>
          </div>`).join('')}
      </div>
      <div class="cyc-legend">
        <div class="cyc-cell">
          <div class="k">${idx === activeIdx ? '当前阶段' : '预览阶段'}</div>
          <div class="v"><b>${CYCLE_STAGES[idx]}</b>${idx === activeIdx ? ` · ${state.phase.verdict.flow}` : ''}</div>
        </div>
        <div class="cyc-cell" style="flex:2">
          <div class="k">AI 操作建议</div>
          <div class="v">${pb.strategy}</div>
        </div>
        <div class="cyc-cell" style="flex:0 0 96px">
          <div class="k">风险等级</div>
          <div class="v"><span class="risk-pill risk-${pb.risk}"><i></i>${pb.risk}</span></div>
        </div>
      </div>
      <div style="margin-top:11px;font-size:11.5px;color:var(--text-4);line-height:1.6">${pb.note}</div>`;
  }

  function statusTag(s) {
    const map = { opp: 'st-opp', attn: 'st-attn', anom: 'st-anom', risk: 'st-risk', idle: 'st-idle' };
    return `<span class="status-tag ${map[s.status]}"><i></i>${s.statusText}</span>`;
  }

  /* 板块强度：后端给的是排名热度 1..6（第 1 名 = 6）。
   * 原先标签表只有 5 项，强度 6 会取到 undefined 并直接显示在页面上。 */
  const STR_LABEL = ['弱', '偏弱', '中', '偏强', '强', '最强'];
  const strengthBars = n => {
    const k = Math.max(0, Math.min(5, Math.round(n || 0)));
    return `<div class="str-bars">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= k ? 'on' : ''}"></i>`).join('')}</div>`;
  };
  const strengthLabel = n => STR_LABEL[Math.max(1, Math.min(6, Math.round(n || 1))) - 1];

  /* 策略风险等级：示例数据里是「低/中等/偏高/高」四个短词，实时接口给的是整句策略说明，
   * 直接塞进 class 会得到 class="risk-加速末端不新开仓。" 这种无效类名（且丢颜色）。
   * 这里优先取短词，取不到就按市场周期回推，保证类名始终有效。 */
  function riskLevel() {
    const raw = state.phase && state.phase.strategy ? String(state.phase.strategy.risk || '') : '';
    const hit = ['低', '中等', '偏高', '高'].find(k => raw === k);
    if (hit) return { level: hit, text: raw };
    const kw = ['偏高', '中等', '高', '低'].find(k => raw.indexOf(k) >= 0);
    const stage = state.phase && state.phase.verdict ? CYCLE_STAGES[state.phase.verdict.cycleIdx] : null;
    const fromCycle = stage && CYCLE_PLAYBOOK[stage] ? CYCLE_PLAYBOOK[stage].risk : null;
    return { level: kw || fromCycle || '中等', text: raw || (fromCycle ? `按「${stage}」阶段的历史经验判断` : '') };
  }

  function sectorRow(s, i) {
    return `
      <div class="sector" data-act="sector" data-name="${s.name}">
        <div class="sector-rank">${pad(i + 1)}</div>
        <div>
          <div class="sector-name">${s.name}</div>
          <div class="sector-note">${s.note}</div>
        </div>
        <div class="sector-chg num ${cls(s.chg)}">${pct(s.chg)}</div>
        <div class="strength">${strengthBars(s.strength)}<span class="str-label">${strengthLabel(s.strength)}</span></div>
        <div>
          <div class="flow">成交 ${(s.amount || 0).toFixed(0)}亿</div>
          <div class="flow-k" style="text-align:right">${s.count ? `${s.count} 只` : ''}${s.leadName ? ` · 领涨 ${s.leadName}` : ''}</div>
        </div>
      </div>`;
  }

  function oppCard(s) {
    const sec = sectorOf(s.sector) || { chg: 0 };
    return `
      <div class="opp-card">
        <div class="opp-head">
          <div class="opp-id">
            <div class="opp-name">${s.name}<span class="code-tag">${s.code}</span></div>
            <div class="opp-sector">${s.sector} · 板块第 ${sectorRank(s.sector)} (${pct(sec.chg)}) · ${s.oppType}</div>
          </div>
          <div class="opp-px">
            <div class="opp-price num ${cls(s.changePct)}">￥${s.price.toFixed(2)}</div>
            <div class="opp-chg num ${cls(s.changePct)}">${pct(s.changePct)}</div>
          </div>
          <div>${statusTag(s)}</div>
        </div>
        <div class="why">
          <div class="why-h">${I.spark}<span>AI 为什么关注？</span></div>
          <div class="why-list">${s.reasons.map(r => `<div class="why-item">${r}</div>`).join('')}</div>
          <div class="one-liner">${s.oneLiner}</div>
        </div>
        <div class="structure">
          <div class="struct-cell"><div class="struct-k">关注区间</div><div class="struct-v">${s.structure.watch}</div></div>
          <div class="struct-cell"><div class="struct-k">风险位置</div><div class="struct-v" style="color:var(--risk)">${s.structure.risk}</div></div>
          <div class="struct-cell"><div class="struct-k">确认位置</div><div class="struct-v" style="color:var(--opp)">${s.structure.confirm}</div></div>
        </div>
        <div class="opp-foot">
          <div class="ai-note">${I.warn}<span>${s.aiWarning || s.oneLiner || '暂无额外提示'}</span></div>
          <button class="btn btn-ai" data-act="stock" data-code="${s.code}">深入分析 ${I.right}</button>
        </div>
      </div>`;
  }

  /* ==========================================================================
     VIEW: AI 驾驶舱
     ========================================================================== */
  function viewDashboard() {
    const m = marketNow(), v = state.phase.verdict, opps = getOpportunities();
    const secs = sectorsNow();
    const top = secs.slice(0, 4);
    return `
      <div class="ws-inner stack">
        <div class="verdict">
          <div class="verdict-top">
            <div class="verdict-main">
              <span class="ai-chip">${I.spark} AI 市场判断</span>
              <div class="verdict-state">
                <span class="state-dot ${v.tone}"></span>
                <h2>${v.text}</h2>
                <span class="verdict-cycle">当前市场周期：<b>${v.flow}</b></span>
              </div>
              <div class="verdict-sum">${v.summary}</div>
            </div>
            <div class="verdict-side">
              ${(() => { const r = riskLevel(); return `
              <div class="kv-mini"><div class="k">今日策略风险</div><div class="v"><span class="risk-pill risk-${r.level}" title="${r.text}"><i></i>${r.level}</span></div></div>`; })()}
              <div class="kv-mini"><div class="k">符合你风格的机会</div><div class="v ${opps.length ? 'ai-txt' : 'muted2'}">${opps.length} 只</div></div>
              <div class="kv-mini"><div class="k">AI 已扫描</div><div class="v muted">${fmtCount(marketTotal())}</div></div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-h">${I.chart}<span class="sec-title">市场周期</span>
            <span class="eyebrow">点击任一阶段查看对应策略</span></div>
          <div class="card-b">${cycleBar(v.cycleIdx, state.cyclePeek)}</div>
        </div>

        <div class="card">
          <div class="card-h">${I.target}<span class="sec-title">今日 AI 交易计划</span>
            <span class="eyebrow">${state.phase.label} 更新</span></div>
          <div class="card-b" style="padding-bottom:6px">
            <div class="eyebrow" style="margin-bottom:7px">今日市场策略</div>
            <div style="font-size:14px;line-height:1.7;color:#cfd5de">${state.phase.strategy.main}</div>
            <div class="eyebrow" style="margin:18px 0 2px">今日主线</div>
          </div>
          ${top.map(sectorRow).join('')}
        </div>

        <div>
          <div class="ws-head" style="margin-bottom:12px">
            <h1 style="font-size:15px">${opps.length ? '符合你交易风格的机会' : '今日机会'}</h1>
            <p>${opps.length ? `AI 已从全市场 ${fmtCount(marketTotal())} 只标的中过滤出 ${opps.length} 只` : 'AI 正在持续扫描'}</p>
          </div>
          ${opps.length ? `<div class="stack">${opps.map(oppCard).join('')}</div>` : emptyOpp()}
        </div>

        ${behaviorReminderCard()}
      </div>`;
  }

  function emptyOpp() {
    return `
      <div class="empty-opp">
        <div class="ic">${I.clock}</div>
        <h3>今日暂无符合你交易系统的高质量机会</h3>
        <p>已扫描全市场 ${fmtCount(marketTotal())} 只标的。当前市场处于${CYCLE_STAGES[state.phase.verdict.cycleIdx]}阶段，被过滤最多的是「明显左侧抄底」与「风险无法定义」两类，它们不属于你的交易系统。</p>
        <div class="advice">${I.check} AI 建议：等待，不交易</div>
        <div style="margin-top:14px;font-size:11.5px;color:var(--text-4)">一天没有交易机会是正常的。AI 会在出现符合条件的标的时主动提醒你。</div>
      </div>`;
  }

  function behaviorReminderCard() {
    const p = REVIEW.patterns[0];
    /* 行为统计必须基于真实交易记录。没有数据时如实说明，不展示编造的统计。 */
    if (!p) return `
      <div class="card">
        <div class="card-h">${I.brain}<span class="sec-title">交易行为监控</span><span class="eyebrow">等待你的交易记录</span></div>
        <div class="card-b">
          <div style="font-size:12.5px;line-height:1.7;color:#c2c8d1">行为统计需要累计你的<b>真实交易记录</b>后才有意义。<b style="color:var(--ai)">当前还没有接入交易记录，所以这里不做统计、也不给结论。</b></div>
          <div style="margin-top:14px;font-size:12px;color:var(--text-3);line-height:1.65">把每天的判断与操作记下来，累计到 20 次，就能算出你的直觉在哪些维度最准。</div>
        </div>
      </div>`;
    return `
      <div class="card">
        <div class="card-h">${I.brain}<span class="sec-title">交易行为监控</span><span class="eyebrow">AI 正在学习你</span></div>
        <div class="card-b">
          <div style="font-size:12.5px;line-height:1.7;color:#c2c8d1">重复行为：<b style="color:var(--attn)">${p.label}</b></div>
          <div class="pattern-bar">
            <div class="pb-top"><span class="muted">过去 ${p.of} 次类似场景</span><span class="num">${p.freq} / ${p.of}</span></div>
            <div class="pb-track"><i style="width:${p.freq / p.of * 100}%"></i></div>
            <div class="pb-note">${p.trend}</div>
          </div>
          <div style="margin-top:14px;font-size:12px;color:var(--text-3);line-height:1.65">这不是一个错误，只是一个模式。知道它存在，你在下一次犹豫时会多一个参考。</div>
        </div>
      </div>`;
  }

  /* ==========================================================================
     涨停连板梯队（数据源：东方财富涨停池）
     --------------------------------------------------------------------------
     为什么要单独一块：腾讯逐只报价能回答「这一只涨停了吗」，但回答不了
     「几连板、封单多大、几点封的、炸过板没」。而短线情绪的第一手信号恰恰是
     空间高度（最高几板）与封板率，不是涨停家数本身。
     数据源不可用时如实留空，绝不用涨幅阈值反推梯队——猜出来的高度比没有数据更危险。
     ========================================================================== */
  function fmtMoney(v) {
    const n = +v || 0;
    if (n >= 1e8) return (n / 1e8).toFixed(2) + '亿';
    if (n >= 1e4) return Math.round(n / 1e4) + '万';
    return String(Math.round(n));
  }

  function ladderCard(b) {
    const L = window.LADDER;
    const head = `${I.ladder}<span class="sec-title">涨停连板梯队</span>`;

    if (!L || !L.up) {
      return `
      <div class="card">
        <div class="card-h">${head}<span class="eyebrow">涨停池未取到</span></div>
        <div class="card-b">
          <div class="ladder-empty">
            连板高度、封单额、封板时间只有「涨停池」类接口才有。当前该数据源未取到，<b>此处不估算</b>——用猜出来的高度判断情绪，比没有数据更危险。<br>
            自算口径仍有效：<b class="up">涨停 ${b.limitUp}</b> / <b class="down">跌停 ${b.limitDown}</b>，含 ST，按交易所权威涨停价逐只核定。
          </div>
        </div>
      </div>`;
    }

    const up = L.up || {}, down = L.down || {};
    const sr = up.sealRate;
    const rows = (up.boards || []).map(g => {
      const first = g.boards === 1;
      const open = state.layers.l1;
      const list = (first && !open) ? g.stocks.slice(0, 8) : g.stocks;
      const rest = g.stocks.length - list.length;
      return `
        <div class="ladder-row">
          <div class="ladder-tag ${g.boards >= 4 ? 'hot' : g.boards >= 2 ? 'warm' : ''}"><b>${g.boards}</b><span>板</span></div>
          <div class="ladder-stocks">
            ${list.map(s => {
              const tip = [
                s.industry,
                `封单 ${fmtMoney(s.sealAmount)}`,
                s.firstSeal ? `${s.firstSeal} 首封` : '',
                s.breakTimes ? `当日炸板 ${s.breakTimes} 次` : '',
              ].filter(Boolean).join(' · ');
              return `<button class="ladder-chip" data-act="stock" data-code="${s.code}" title="${tip}">
                <span class="lc-n">${s.name}</span>${s.breakTimes ? '<i class="lc-brk" title="当日炸板">炸</i>' : ''}<em class="lc-s">${fmtMoney(s.sealAmount)}</em>
              </button>`;
            }).join('')}
            ${rest > 0 ? `<button class="ladder-more" data-act="layer" data-layer="l1">+${rest}</button>` : ''}
            ${first && open && g.stocks.length > 8 ? '<button class="ladder-more" data-act="layer" data-layer="l1">收起</button>' : ''}
          </div>
        </div>`;
    }).join('');

    const sealRead = sr == null ? ''
      : sr >= 80 ? '封板率很高、炸板很少，接力意愿强，属于适合进攻的情绪环境。'
        : sr >= 65 ? '封板率尚可，局部有炸板但前排仍稳，注意区分核心与跟风。'
          : '封板率偏低、炸板频繁，接力意愿弱，此时追高的代价会明显放大。';

    return `
      <div class="card">
        <div class="card-h">${head}<span class="eyebrow">东财涨停池 · ${L.date}</span></div>
        <div class="card-b">
          <div class="metrics">
            <div class="metric"><div class="metric-k">最高连板</div><div class="metric-v ${up.maxBoards >= 4 ? 'up' : ''}">${up.maxBoards || '—'} 板</div></div>
            <div class="metric"><div class="metric-k">连板家数</div><div class="metric-v up">${up.lianbanCount || 0}</div></div>
            <div class="metric"><div class="metric-k">封板率</div><div class="metric-v ${sr >= 75 ? 'up' : sr >= 60 ? '' : 'down'}">${sr != null ? sr + '%' : '—'}</div></div>
            <div class="metric"><div class="metric-k">炸板</div><div class="metric-v ${up.broken > 15 ? 'down' : ''}">${up.broken || 0}</div></div>
          </div>

          ${L.lead ? `<div class="ai-read">${I.spark}<span>空间龙头 <b>${L.lead.name}</b>（${L.lead.boards} 板 · ${L.lead.industry || '—'}），封单 ${fmtMoney(L.lead.sealAmount)}${L.lead.firstSeal ? `，${L.lead.firstSeal} 首封` : ''}。梯队中封单最大者，通常就是资金最认可的那一只。</span></div>` : ''}

          <div class="ladder">${rows || '<div class="ladder-empty">今日暂无涨停个股。</div>'}</div>

          <div class="ladder-foot">
            ${sealRead ? `${sealRead}<br>` : ''}
            <span class="muted">口径：东财池收录 ${up.poolTotal || 0} 只（不含 ST）；本平台自算 ${up.ourTotal != null ? up.ourTotal : b.limitUp} 只（含 ST，ST 与主板普通股现同为 10% 涨跌幅）。跌停 ${down.poolTotal || 0} 只${down.maxDays > 1 ? `，最多 ${down.maxDays} 连跌` : ''}。</span>
          </div>
        </div>
      </div>`;
  }

  /* ==========================================================================
     VIEW: AI 选股
     ========================================================================== */
  function viewScreener() {
    const all = Object.values(STOCKS);
    const styleOn = state.screener.styleFilter;
    let list = all.filter(s => s.status !== 'idle');
    if (styleOn) list = list.filter(s => s.fitsStyle && OPP_POOL.some(o => o.code === s.code && state.simTime >= o.at));
    else list = list.filter(s => s.code !== '301062' && s.code !== '605116');
    list.sort((a, b) => b.changePct - a.changePct);
    const filteredTotal = FILTER_RULES.reduce((a, r) => a + r.count, 0);

    return `
      <div class="ws-inner stack">
        <div class="ws-head"><h1>AI 选股</h1><p>不是帮你看更多股票，而是帮你在正确的时间看到少数真正值得关注的股票</p></div>

        <div class="card">
          <div class="card-b">
            <div class="filters">
              <div class="filter-row">
                <div class="k">市场环境（AI 自动判断，不可手动覆盖）</div>
                <div class="row" style="gap:8px;flex-wrap:wrap">
                  <span class="status-tag st-${state.phase.verdict.tone === 'strong' ? 'opp' : 'attn'}"><i></i>${state.phase.verdict.text}</span>
                  <span class="opt on" style="cursor:default">周期：${CYCLE_STAGES[state.phase.verdict.cycleIdx]}</span>
                  <span class="opt" style="cursor:default">风险：${riskLevel().level}</span>
                </div>
              </div>
              <div class="filter-row">
                <div class="k">机会类型</div>
                <div class="opts">
                  ${OPP_TYPES.map(t => `<button class="opt ${state.screener.types[t.key] ? 'on' : ''}" data-act="opt" data-key="${t.key}">${t.label}</button>`).join('')}
                </div>
                <div class="filtered-note">默认优先级：<b>热门题材 + 主力资金 + AI 动态判断</b></div>
              </div>
              <div class="switch-row">
                <div class="switch ${styleOn ? 'on' : ''}" data-act="style-toggle"><i></i></div>
                <div class="switch-txt">
                  <div class="t">符合我的交易风格</div>
                  <div class="d">短线 / 右侧交易 / 强势股 / 风险可定义 · 默认开启</div>
                </div>
              </div>
              ${styleOn ? `
              <div>
                <div class="k" style="font-size:10px;letter-spacing:.05em;color:var(--text-4);margin-bottom:8px">系统已自动过滤 ${filteredTotal} 只</div>
                <div class="opts">
                  ${FILTER_RULES.map(r => `<span class="opt" style="cursor:default;color:var(--text-4)">${r.label} <b class="num" style="color:var(--text-3)">${r.count}</b></span>`).join('')}
                </div>
              </div>` : `
              <div class="filtered-note" style="color:var(--attn)">已关闭风格过滤。列表中包含不符合你交易系统的标的（例如极端高位加速、左侧下跌），AI 仍会标注原因。</div>`}
            </div>
          </div>
        </div>

        ${list.length ? `
        <div class="card">
          <div class="card-h">${I.search}<span class="sec-title">筛选结果</span><span class="eyebrow">${list.length} 只</span></div>
          <table class="tbl only-wide">
            <thead><tr>
              <th>标的</th><th>板块</th><th class="r">现价</th><th class="r">涨幅</th>
              <th>AI 判断</th><th>一句话理由</th><th class="r">风险位</th>
            </tr></thead>
            <tbody>
              ${list.map(s => `
                <tr data-act="stock" data-code="${s.code}">
                  <td><div class="nm">${s.name}</div><div class="cd">${s.code}</div></td>
                  <td class="muted">${s.sector}</td>
                  <td class="r num ${cls(s.changePct)}">${s.price.toFixed(2)}</td>
                  <td class="r num ${cls(s.changePct)}">${pct(s.changePct)}</td>
                  <td>${statusTag(s)}</td>
                  <td class="cell-reason">${s.oneLiner}</td>
                  <td class="r num" style="color:${s.structure.risk.includes('无法') ? 'var(--risk)' : 'var(--text-2)'}">${s.structure.risk}</td>
                </tr>`).join('')}
            </tbody>
          </table>
          <div class="only-narrow sc-list">
            ${list.map(s => `
              <div class="sc">
                <div class="sc-top">
                  <div class="sc-id">
                    <div class="sc-nm">${s.name}<span class="code-tag">${s.code}</span></div>
                    <div class="sc-sub">${s.sector} · 板块第 ${sectorRank(s.sector)}</div>
                  </div>
                  <div class="sc-px">
                    <div class="sc-price num ${cls(s.changePct)}">${s.price.toFixed(2)}</div>
                    <div class="sc-chg num ${cls(s.changePct)}">${pct(s.changePct)}</div>
                  </div>
                </div>
                <div class="sc-tags">${statusTag(s)}<span class="status-tag st-idle"><i></i>${s.oppType}</span></div>
                <div class="sc-reason">${s.oneLiner}</div>
                <div class="sc-kv">
                  <span>风险位</span><b class="num" style="color:${s.structure.risk.includes('无法') ? 'var(--risk)' : 'var(--text-2)'}">${s.structure.risk}</b>
                  <span>确认位</span><b class="num">${s.structure.confirm}</b>
                </div>
                <div class="sc-foot">
                  <button class="btn btn-sm" data-act="stock" data-code="${s.code}">深入分析 ${I.right}</button>
                  <div class="spacer"></div>
                  <button class="btn btn-sm btn-ghost" data-act="watch-toggle" data-code="${s.code}">${Local.has(s.code) ? '取消自选' : '加自选'}</button>
                </div>
              </div>`).join('')}
          </div>
        </div>` : emptyOpp()}
      </div>`;
  }

  /* ==========================================================================
     VIEW: 市场
     ========================================================================== */
  function viewMarket() {
    const m = marketNow(), b = m.breadth, secs = sectorsNow();
    const ratio = b.up / (b.up + b.down) * 100;
    return `
      <div class="ws-inner stack">
        <div class="ws-head"><h1>市场</h1><p>AI 结论优先，数据用于证明结论</p></div>

        <div class="card">
          <div class="card-h">${I.spark}<span class="sec-title">AI 市场解读</span><span class="eyebrow">${state.phase.label}</span></div>
          <div class="card-b">
            <div class="verdict-state" style="margin-top:0">
              <span class="state-dot ${state.phase.verdict.tone}"></span>
              <h2 style="font-size:18px;font-weight:620">${state.phase.verdict.text}</h2>
              <span class="verdict-cycle">${state.phase.verdict.flow}</span>
            </div>
            <div class="verdict-sum" style="font-size:12.5px">${state.phase.verdict.summary}</div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-h"><span class="sec-title">指数</span></div>
            <div class="card-b" style="padding:0">
              ${m.indices.map(x => `
                <div class="sector" style="grid-template-columns:1fr 92px 78px">
                  <div><div class="sector-name">${x.name}</div><div class="sector-note">${x.code}</div></div>
                  <div class="num ${cls(x.chg)}" style="text-align:right;font-size:14px;font-weight:600">${x.value.toFixed(2)}</div>
                  <div class="num ${cls(x.chg)}" style="text-align:right">${pct(x.chg)}</div>
                </div>`).join('')}
            </div>
          </div>
          <div class="card">
            <div class="card-h"><span class="sec-title">市场情绪</span></div>
            <div class="card-b">
              <div class="metrics">
                <div class="metric"><div class="metric-k">上涨家数</div><div class="metric-v up">${b.up}</div></div>
                <div class="metric"><div class="metric-k">下跌家数</div><div class="metric-v down">${b.down}</div></div>
                <div class="metric"><div class="metric-k">涨停</div><div class="metric-v up">${b.limitUp}</div></div>
                <div class="metric"><div class="metric-k">跌停</div><div class="metric-v down">${b.limitDown}</div></div>
                <div class="metric"><div class="metric-k">平盘家数</div><div class="metric-v">${b.flat}</div></div>
                <div class="metric"><div class="metric-k">两市成交额</div><div class="metric-v">${b.turnover.toLocaleString()}亿</div></div>
                <div class="metric"><div class="metric-k">较昨日</div><div class="metric-v ${cls(b.turnoverChg)}">${b.turnoverChg == null ? '<span class="muted2">无昨日数据</span>' : pct(b.turnoverChg)}</div></div>
                <div class="metric"><div class="metric-k">赚钱效应</div><div class="metric-v ${ratio > 55 ? 'up' : ratio < 45 ? 'down' : ''}">${ratio.toFixed(0)}%</div></div>
              </div>
              <div class="ai-read">${I.spark}<span>${ratio > 60 ? '赚钱效应仍在扩张，随机买入也容易盈利，属于进攻窗口。' : ratio > 48 ? '赚钱效应收敛，市场从普涨转为结构性，此时选错方向的代价明显上升。' : '亏钱效应占优，多数标的即使正确判断方向也难以获利，应降低交易频率。'}</span></div>
            </div>
          </div>
        </div>

        ${ladderCard(b)}

        <div class="card">
          <div class="card-h">${I.chart}<span class="sec-title">板块强弱</span><span class="eyebrow">按当前强度排序 · 主线在最上方</span></div>
          ${secs.map(sectorRow).join('')}
        </div>

        <div class="card">
          <div class="card-h">${I.clock}<span class="sec-title">市场周期与策略</span></div>
          <div class="card-b">${cycleBar(state.phase.verdict.cycleIdx, state.cyclePeek)}</div>
        </div>
      </div>`;
  }

  /* ==========================================================================
     VIEW: 自选
     ========================================================================== */
  /* ==========================================================================
     VIEW: 自选
     --------------------------------------------------------------------------
     自选/持仓/交易记录是「只有你知道」的数据，行情接口给不了。
     此前这三处用的是 data.js 里写死的样例，且实时模式下会被过滤成空表。
     现在：默认空 + 明确空态 + 本地录入 + 按需取行情。
     ========================================================================== */
  /* 通用空态：宁可说「这里还没有数据」，也不用样例冒充你的记录 */
  function emptyData(icon, title, desc, extra) {
    return `
      <div class="empty-opp">
        <div class="ic">${icon}</div>
        <h3>${title}</h3>
        <p>${desc}</p>
        ${extra ? `<div class="empty-act">${extra}</div>` : ''}
      </div>`;
  }

  /* 通用录入表单外壳 */
  function formCard(o) {
    const open = !!state.forms[o.key];
    return `
      <div class="card">
        <div class="card-h">${o.icon}<span class="sec-title">${o.title}</span>
          <span class="eyebrow">${o.eyebrow || ''}</span>
          <button class="btn btn-sm ${open ? '' : 'btn-ai'}" data-act="form" data-form="${o.key}">
            ${open ? '收起' : `${I.plus}<span>${o.addLabel}</span>`}
          </button>
        </div>
        ${open ? `<div class="card-b">
          <div class="form-grid">${o.fields}</div>
          <div class="form-act">
            <button class="btn btn-ai" data-act="${o.submit}">${o.submitLabel}</button>
            <span class="form-hint">${o.hint || ''}</span>
          </div>
        </div>` : ''}
      </div>`;
  }

  const field = (id, label, ph, type) =>
    `<label class="fld"><span>${label}</span><input id="${id}" data-keep ${type ? `type="${type}"` : ''} placeholder="${ph || ''}" /></label>`;

  /* 自选的一行（窄屏卡片）。池内标的带完整 AI 判断，池外标的只显示行情 —— 不编 AI 结论。 */
  function watchCard(r) {
    const s = r.s, q = r.q;
    const price = s ? s.price : (q ? q.price : null);
    const chg = s ? s.changePct : (q ? q.changePct : null);
    const name = s ? s.name : (q ? q.name : r.code);
    return `
      <div class="sc">
        <div class="sc-top">
          <div class="sc-id">
            <div class="sc-nm">${name}<span class="code-tag">${r.code}</span></div>
            <div class="sc-sub">${s ? s.sector : '未在今日筛选池'}</div>
          </div>
          ${chg == null
        ? `<div class="sc-px"><div class="sc-na">取不到行情</div></div>`
        : `<div class="sc-px">
                 <div class="sc-price num ${cls(chg)}">${price.toFixed(2)}</div>
                 <div class="sc-chg num ${cls(chg)}">${pct(chg)}</div>
               </div>`}
        </div>
        ${s ? `<div class="sc-tags">${statusTag(s)}</div>
               <div class="sc-reason">${s.oneLiner}</div>
               <div class="sc-kv">
                 <span>监控条件</span><b class="num">${s.structure.confirm}</b>
                 <span>风险位</span><b class="num">${s.structure.risk}</b>
               </div>`
        : `<div class="sc-reason muted2">未进入今日 AI 筛选池，因此没有 AI 判断，只显示行情。它仍在监控中，一旦出现符合你风格的结构变化会出现在机会列表。</div>`}
        <div class="sc-foot">
          <button class="btn btn-sm btn-ghost" data-act="stock" data-code="${r.code}">查看分析 ${I.right}</button>
          <div class="spacer"></div>
          <button class="btn btn-sm btn-ghost" data-act="watch-del" data-code="${r.code}">移除</button>
        </div>
      </div>`;
  }

  function viewWatchlist() {
    const codes = Local.all().watchlist;
    const rows = codes.map(code => {
      const s = STOCKS[code];
      return s ? { code, s, q: null } : { code, s: null, q: Local.quoteOf(code) };
    });
    const inPool = rows.filter(r => r.s).length;

    return `
      <div class="ws-inner stack">
        <div class="ws-head">
          <h1>自选</h1>
          <p>AI 持续监控，只在出现结构变化时提醒你 · 数据保存在本机浏览器</p>
        </div>

        ${formCard({
      key: 'watch', icon: I.star, title: '自选股', addLabel: '添加自选',
      eyebrow: `${rows.length} 只`,
      fields: field('wlCodes', '股票代码', '如 600519，多个用逗号分隔'),
      submit: 'watch-add', submitLabel: '添加到自选',
      hint: '保存后会单独取这只股票的实时行情，即使它不在今日筛选池里也能看到价格。',
    })}

        ${rows.length ? `
        <div class="card">
          <div class="card-h">${I.star}<span class="sec-title">我的自选</span>
            <span class="eyebrow">${rows.length} 只 · 其中 ${inPool} 只有 AI 判断</span>
          </div>
          <table class="tbl only-wide">
            <thead><tr>
              <th>标的</th><th>板块</th><th class="r">现价</th><th class="r">涨幅</th>
              <th>AI 状态</th><th>AI 当前判断</th><th class="r">监控条件</th><th></th>
            </tr></thead>
            <tbody>
              ${rows.map(r => `
                <tr data-act="stock" data-code="${r.code}">
                  <td><div class="nm">${r.s ? r.s.name : (r.q ? r.q.name : r.code)}</div><div class="cd">${r.code}</div></td>
                  <td class="muted">${r.s ? r.s.sector : '—'}</td>
                  <td class="r num ${r.s ? cls(r.s.changePct) : ''}">${r.s ? r.s.price.toFixed(2) : '—'}</td>
                  <td class="r num ${r.s ? cls(r.s.changePct) : ''}">${r.s ? pct(r.s.changePct) : '—'}</td>
                  <td>${r.s ? statusTag(r.s) : '<span class="muted2">池外</span>'}</td>
                  <td class="cell-reason">${r.s ? r.s.oneLiner : '未进入今日 AI 筛选池'}</td>
                  <td class="r num muted" style="font-size:11.5px">${r.s ? r.s.structure.confirm : '—'}</td>
                  <td class="r"><button class="btn btn-sm btn-ghost" data-act="watch-del" data-code="${r.code}">移除</button></td>
                </tr>`).join('')}
            </tbody>
          </table>
          <div class="only-narrow sc-list">${rows.map(watchCard).join('')}</div>
        </div>
        <div class="card">
          <div class="card-b">
            <div class="ai-read">${I.spark}<span>自选是你自己维护的清单，<b>只存在这台设备的浏览器里</b>，不会上传到任何服务器。其中不符合你交易系统的标的（例如左侧下跌、极端高位）AI 不会放进机会列表，但会保留监控。</span></div>
          </div>
        </div>` : emptyData(I.star, '还没有自选股',
      '自选、持仓、交易记录都属于只有你知道的数据，任何行情接口都给不了。这里以前显示的是写死的样例，已经移除 —— 宁可空着，也不用假数据充数。你自己添加后保存在本机浏览器，刷新和关闭都不会丢。',
      `<button class="btn btn-ai" data-act="demo-load">载入示例数据看版式</button>
             <button class="btn" data-act="form" data-form="watch">${I.plus}<span>直接添加自选</span></button>`)}
      </div>`;
  }

  /* ==========================================================================
     VIEW: 我的持仓
     ========================================================================== */
  function viewPositions() {
    const own = Local.all().positions;
    const rows = own.map(p => {
      const s = STOCKS[p.code];                       // 池内 → 有 AI 判断
      const q = s ? null : Local.quoteOf(p.code);      // 池外 → 只有行情
      const price = s ? s.price : (q ? q.price : null);
      const pnlPct = price == null ? null : (price - p.cost) / p.cost * 100;
      const pnl = price == null ? null : (price - p.cost) * p.shares;
      return { ...p, s, q, price, pnlPct, pnl };
    });
    const priced = rows.filter(r => r.price != null);
    const total = priced.reduce((a, r) => a + r.pnl, 0);
    const mv = priced.reduce((a, r) => a + r.price * r.shares, 0);
    const trades = Local.all().trades;

    return `
      <div class="ws-inner stack">
        <div class="ws-head">
          <h1>我的交易</h1>
          <p>AI 不因为价格下跌就建议卖出，而是判断当初的买入理由是否仍然成立 · 数据保存在本机浏览器</p>
        </div>

        ${formCard({
      key: 'pos', icon: I.bag, title: '录入持仓', addLabel: '录入持仓',
      eyebrow: `${own.length} 笔`,
      fields:
        field('posCode', '股票代码', '如 600519') +
        field('posCost', '成本价', '如 1450.00', 'number') +
        field('posShares', '数量（股）', '如 100', 'number') +
        field('posDate', '买入日期', '如 09/18') +
        field('posReason', '买入理由（可留空）', '当时为什么买？写下来，之后才能判断逻辑是否还成立'),
      submit: 'pos-add', submitLabel: '保存持仓',
      hint: '同一代码重复录入会覆盖上一条。买入理由写得越具体，之后 AI 判断「逻辑是否失效」越有依据。',
    })}

        ${own.length ? `
        <div class="card"><div class="card-b">
          <div class="metrics">
            <div class="metric"><div class="metric-k">持仓市值</div><div class="metric-v">￥${(mv / 10000).toFixed(2)}万</div></div>
            <div class="metric"><div class="metric-k">浮动盈亏</div><div class="metric-v ${cls(total)}">${sign(total)}${(total / 10000).toFixed(2)}万</div></div>
            <div class="metric"><div class="metric-k">持仓数量</div><div class="metric-v">${rows.length}</div></div>
            <div class="metric"><div class="metric-k">当前周期</div><div class="metric-v" style="font-size:12px">${CYCLE_STAGES[state.phase.verdict.cycleIdx]}</div></div>
          </div>
          ${priced.length < rows.length ? `<div class="form-hint" style="margin-top:10px">${rows.length - priced.length} 笔暂时取不到行情（停牌或代码有误），未计入市值与盈亏。</div>` : ''}
        </div></div>

        ${rows.map(r => {
      const nm = r.s ? r.s.name : (r.q ? r.q.name : r.code);
      const sector = r.s ? r.s.sector : '—';
      return `
          <div class="pos-card">
            <div class="pos-head">
              <div class="pos-id">
                <div class="pos-nm">${nm}<span class="code-tag">${r.code}</span>
                  ${r.s ? statusTag(r.s) : ''}</div>
                <div class="pos-sub">${sector}${r.buyDate ? ` · 买入 ${r.buyDate}` : ''} · 持仓 ${r.shares} 股</div>
              </div>
              <div class="pos-nums">
                <div class="pos-n"><div class="k">成本</div><div class="v">${r.cost.toFixed(2)}</div></div>
                <div class="pos-n"><div class="k">现价</div><div class="v ${r.price == null ? 'muted2' : cls(r.s ? r.s.changePct : r.q.changePct)}">${r.price == null ? '—' : r.price.toFixed(2)}</div></div>
                <div class="pos-n"><div class="k">盈亏</div><div class="v ${r.pnlPct == null ? 'muted2' : cls(r.pnlPct)}">${r.pnlPct == null ? '—' : pct(r.pnlPct)}</div></div>
                <div class="pos-n"><div class="k">金额</div><div class="v ${r.pnl == null ? 'muted2' : cls(r.pnl)}">${r.pnl == null ? '—' : sign(r.pnl) + Math.round(r.pnl).toLocaleString('en-US')}</div></div>
              </div>
            </div>
            <div class="pos-logic">
              <div class="eyebrow" style="margin-bottom:7px">你记录的买入理由</div>
              ${r.reason
          ? `<div class="logic-box"><span style="color:var(--ai)">${I.spark}</span><span>${r.reason}</span></div>`
          : `<div class="logic-box" style="border-left:2px solid var(--line)"><span class="muted2">录入持仓时没有填买入理由，因此这里无法判断「逻辑是否还成立」。编辑该笔持仓可补上。</span></div>`}
              <div class="row" style="margin-top:11px">
                <div class="spacer"></div>
                <button class="btn btn-sm btn-ghost" data-act="pos-del" data-code="${r.code}">删除该笔</button>
                ${r.s ? `<button class="btn btn-sm" data-act="stock" data-code="${r.code}">查看完整分析 ${I.right}</button>` : ''}
              </div>
            </div>
          </div>`;
    }).join('')}

        ${behaviorPanel()}` : emptyData(I.bag, '还没有持仓记录',
      '持仓成本、数量、买入理由只有你自己知道，行情接口给不了。这里以前显示的是写死的样例，已经移除。录入后保存在本机浏览器，可以随时改或删。',
      `<button class="btn btn-ai" data-act="demo-load">载入示例数据看版式</button>
             <button class="btn" data-act="form" data-form="pos">${I.plus}<span>直接录入持仓</span></button>`)}

        ${formCard({
      key: 'trade', icon: I.book, title: '交易记录', addLabel: '记一笔',
      eyebrow: `${trades.length} 笔`,
      fields:
        field('trDate', '日期', '如 09/22') +
        field('trCode', '股票代码', '如 600519') +
        `<label class="fld"><span>方向</span><select id="trSide" data-keep><option value="buy">买入</option><option value="sell">卖出</option></select></label>` +
        field('trPrice', '成交价', '如 1450.00', 'number') +
        field('trShares', '数量（股）', '如 100', 'number') +
        field('trReason', '交易理由', '为什么做这笔？') +
        `<label class="fld"><span>是否计划内</span><select id="trPlanned" data-keep><option value="1">计划内</option><option value="0">计划外（临时决定）</option></select></label>` +
        field('trResult', '结果 %（可留空）', '如 -3.1', 'number'),
      submit: 'trade-add', submitLabel: '保存这笔',
      hint: '「计划内 / 计划外」是行为统计的基础。累计到 20 笔就能算出你的直觉在哪些维度最准。',
    })}

        ${trades.length ? `
        <div class="card">
          <div class="card-h">${I.book}<span class="sec-title">我的交易记录</span><span class="eyebrow">${trades.length} 笔 · 计划内 ${trades.filter(t => t.planned).length} 笔</span></div>
          <table class="tbl only-wide">
            <thead><tr><th>时间</th><th>标的</th><th>方向</th><th class="r">价格</th><th class="r">数量</th><th>交易理由</th><th>计划内</th><th class="r">结果</th><th></th></tr></thead>
            <tbody>
              ${trades.map((t, i) => {
      const q = Local.quoteOf(t.code);
      const nm = (STOCKS[t.code] && STOCKS[t.code].name) || (q && q.name) || t.code;
      return `
                <tr>
                  <td class="muted num" style="font-size:11.5px">${t.date || '—'}</td>
                  <td><div class="nm">${nm}</div><div class="cd">${t.code}</div></td>
                  <td><span style="color:${t.side === 'buy' ? 'var(--up)' : 'var(--down)'}">${t.side === 'buy' ? '买入' : '卖出'}</span></td>
                  <td class="r num">${t.price.toFixed(2)}</td>
                  <td class="r num muted">${t.shares}</td>
                  <td class="cell-reason">${t.reason || '—'}</td>
                  <td>${t.planned ? '<span style="color:var(--opp)">是</span>' : '<span style="color:var(--attn)">否</span>'}</td>
                  <td class="r num ${t.result === null ? 'muted2' : cls(t.result)}">${t.result === null ? '—' : pct(t.result)}</td>
                  <td class="r"><button class="btn btn-sm btn-ghost" data-act="trade-del" data-idx="${i}">删除</button></td>
                </tr>`;
    }).join('')}
            </tbody>
          </table>
          <div class="only-narrow sc-list">
            ${trades.map((t, i) => {
      const q = Local.quoteOf(t.code);
      const nm = (STOCKS[t.code] && STOCKS[t.code].name) || (q && q.name) || t.code;
      return `
              <div class="sc">
                <div class="sc-top">
                  <div class="sc-id">
                    <div class="sc-nm">${nm}<span class="code-tag">${t.code}</span></div>
                    <div class="sc-sub">${t.date || '—'} · ${t.shares} 股</div>
                  </div>
                  <div class="sc-px">
                    <div class="sc-price num" style="color:${t.side === 'buy' ? 'var(--up)' : 'var(--down)'}">${t.side === 'buy' ? '买入' : '卖出'}</div>
                    <div class="sc-chg num">${t.price.toFixed(2)}</div>
                  </div>
                </div>
                <div class="sc-tags">
                  <span class="status-tag ${t.planned ? 'st-opp' : 'st-attn'}"><i></i>${t.planned ? '计划内' : '计划外'}</span>
                  ${t.result === null ? '' : `<span class="status-tag st-idle"><i></i>结果 ${pct(t.result)}</span>`}
                </div>
                <div class="sc-reason">${t.reason || '未填写交易理由'}</div>
                <div class="sc-foot">
                  <div class="spacer"></div>
                  <button class="btn btn-sm btn-ghost" data-act="trade-del" data-idx="${i}">删除</button>
                </div>
              </div>`;
    }).join('')}
          </div>
        </div>` : emptyData(I.book, '还没有交易记录',
      '这笔交易当时为什么做、是不是计划内，只有你自己知道。这里以前显示的是写死的样例，已经移除。记录累计到 20 笔，才能算出你反复出现的行为模式。',
      `<button class="btn btn-ai" data-act="demo-load">载入示例数据看版式</button>
             <button class="btn" data-act="form" data-form="trade">${I.plus}<span>直接记一笔</span></button>`)}
      </div>`;
  }

  function behaviorPanel() {
    return `
      <div class="card">
        <div class="card-h">${I.brain}<span class="sec-title">交易行为监控</span><span class="eyebrow">基于你的真实交易记录</span></div>
        <div class="card-b">
          ${REVIEW.patterns.length ? REVIEW.patterns.map(p => `
            <div class="pattern-bar" style="margin-bottom:16px">
              <div class="pb-top"><span>${p.label}</span><span class="num muted">${p.freq} / ${p.of}</span></div>
              <div class="pb-track"><i style="width:${p.freq / p.of * 100}%;background:${p.freq / p.of > 0.5 ? 'var(--attn)' : p.freq / p.of > 0.25 ? 'var(--anom)' : 'var(--text-4)'}"></i></div>
              <div class="pb-note">${p.trend}</div>
            </div>`).join('') : '<div class="pb-note" style="margin-bottom:6px">尚无行为统计：需要累计你的真实交易记录后才会生成（此前展示的数字是写死的样例，已移除）。</div>'}
          <div class="ai-read">${I.spark}<span>${REVIEW.behaviorSummary}</span></div>
        </div>
      </div>`;
  }

  /* ==========================================================================
     VIEW: 交易复盘
     ========================================================================== */
  function viewReview() {
    const closed = state.simTime >= 900;
    return `
      <div class="ws-inner stack">
        <div class="ws-head"><h1>今日 AI 交易复盘</h1><p>${REVIEW.date} · ${closed ? '收盘后自动生成' : '盘中实时更新，收盘后定稿'}</p></div>

        ${!closed ? `<div class="card"><div class="card-b"><div class="ai-read">${I.clock}<span>当前尚未收盘（${fmtTime(state.simTime)}）。下方为盘中实时版本，收盘后 AI 会自动生成完整复盘。你可以把模拟时间推进到 15:00 查看定稿版本。</span></div></div></div>` : ''}

        <div class="review-hero">
          <span class="ai-chip">${I.book} 今日市场</span>
          <div style="font-size:13px;line-height:1.75;color:#cdd3dc;margin-top:13px">${REVIEW.marketSummary}</div>
          <div style="margin-top:12px;font-size:12px;color:var(--text-3)">今日市场周期路径：<b style="color:var(--ai)">${REVIEW.cycleText}</b></div>
          <div class="rv-stats">
            ${REVIEW.stats.map(s => `<div class="rv-stat"><div class="k">${s.k}</div><div class="v ${s.cls}">${s.v}</div></div>`).join('')}
          </div>
        </div>

        <div class="card">
          <div class="rv-block">
            <div class="rv-h"><div class="ic ic-good">${I.check}</div><div class="t">做得好的</div></div>
            <div class="rv-list">${REVIEW.good.map(t => `<div class="rv-item">${t}</div>`).join('')}</div>
          </div>
          <div class="rv-block">
            <div class="rv-h"><div class="ic ic-imp">${I.bulb}</div><div class="t">可以改进的</div></div>
            <div class="rv-list">${REVIEW.improve.map(t => `<div class="rv-item">${t}</div>`).join('')}</div>
          </div>
          <div class="rv-block">
            <div class="rv-h"><div class="ic ic-miss">${I.target}</div><div class="t">错失机会</div>
              <span class="eyebrow" style="margin-left:auto">AI 发现 → 你没有买 → 后续走势</span></div>
            ${REVIEW.missed.map(m => `
              <div class="miss-row">
                <div>
                  <div class="row" style="gap:8px">
                    <span style="font-size:13px;font-weight:600">${m.name}</span>
                    <span class="code-tag">${m.code}</span>
                    <span class="opt" style="cursor:default;font-size:10.5px;color:var(--attn);border-color:rgba(216,161,61,.3)">${m.reasonTag}</span>
                  </div>
                  <div class="miss-flow">
                    <span>${I.spark} AI 发现：${m.found}</span>
                    <span>${I.arrow}</span>
                    <span>你的行为：${m.action}</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--text-3);margin-top:6px;line-height:1.55">${m.note}</div>
                </div>
                <div>
                  <div class="eyebrow" style="text-align:right">后续</div>
                  <div class="miss-after ${m.after.startsWith('+') ? 'up' : 'muted'}">${m.after}</div>
                </div>
              </div>`).join('')}
          </div>
          <div class="rv-block">
            <div class="rv-h"><div class="ic ic-beh">${I.brain}</div><div class="t">行为模式</div></div>
            ${REVIEW.patterns.length ? REVIEW.patterns.map(p => `
              <div class="pattern-bar" style="margin-bottom:14px">
                <div class="pb-top"><span>${p.label}</span><span class="num muted">${p.freq} / ${p.of}</span></div>
                <div class="pb-track"><i style="width:${p.freq / p.of * 100}%;background:${p.freq / p.of > 0.5 ? 'var(--attn)' : 'var(--text-4)'}"></i></div>
                <div class="pb-note">${p.trend}</div>
              </div>`).join('') : '<div class="pb-note">尚无行为统计：需要累计真实交易记录后才会生成。</div>'}
            <div class="ai-read">${I.spark}<span>${REVIEW.behaviorSummary}</span></div>
          </div>
          <div class="rv-block">
            <div class="rv-h"><div class="ic ic-beh">${I.arrow}</div><div class="t">明日建议</div>
              <span class="eyebrow" style="margin-left:auto">不预测股票，只给行为建议</span></div>
            <div class="rv-list">${REVIEW.tomorrow.map(t => `<div class="rv-item">${t}</div>`).join('')}</div>
          </div>
        </div>
      </div>`;
  }

  /* ==========================================================================
     VIEW: 个股（逐层深入）
     ========================================================================== */
  function viewStock() {
    const s = STOCKS[state.stockCode];
    if (!s) return '<div class="ws-inner">未找到标的</div>';
    const sec = sectorOf(s.sector) || { chg: 0 };
    const dec = state.decisions[s.code];
    const intu = state.intuitions[s.code];
    const judg = state.judgments[s.code];

    return `
      <div class="ws-inner">
        <button class="back-link" data-act="back">${I.left} 返回${VIEW_LABEL[state.prevView] || '驾驶舱'}</button>

        <!-- 第一层：快速判断 -->
        <div class="stock-hero">
          <div class="hero-top">
            <div class="hero-id">
              <h1>${s.name}<span class="code-tag">${s.exchange}·${s.code}</span></h1>
              <div class="hero-meta">
                <span>${s.sector}</span><span class="muted2">·</span>
                <span>板块第 ${sectorRank(s.sector)} <span class="${cls(sec.chg)}">${pct(sec.chg)}</span></span>
                <span class="muted2">·</span><span>${s.oppType}</span>
                <span class="muted2">·</span><span>换手 ${s.turnoverRate}%</span>
                <span class="muted2">·</span><span>量比 ${s.volumeRatio}</span>
              </div>
            </div>
            <div class="hero-px">
              <div class="hero-price num ${cls(s.changePct)}">￥${s.price.toFixed(2)}</div>
              <div class="hero-chg num ${cls(s.changePct)}">${pct(s.changePct)} <span class="muted2" style="font-size:11px">${sign(s.price - s.prevClose)}${(s.price - s.prevClose).toFixed(2)}</span></div>
            </div>
          </div>
          <div class="quick-verdict">
            <div class="qv-state">
              <span class="ai-chip">${I.spark} AI 快速判断</span>
              ${statusTag(s)}
              <div class="spacer"></div>
              <button class="btn btn-sm ${Local.has(s.code) ? '' : 'btn-ai'}" data-act="watch-toggle" data-code="${s.code}">${Local.has(s.code) ? '取消自选' : '加自选'}</button>
            </div>
            <div class="qv-why">${s.headline}</div>
          </div>
        </div>

        <!-- 第二层：深入分析 -->
        <div class="layer ${state.layers.l2 ? 'open' : ''}">
          <button class="layer-h" data-act="layer" data-layer="l2">
            <span class="layer-n">L2</span>
            <span><span class="layer-t">详细分析</span>　<span class="layer-sub">市场环境 · 板块 · 个股 · 资金 · 消息</span></span>
            <span class="layer-caret">${I.down}</span>
          </button>
          <div class="layer-b">
            <div class="analysis-block">
              <div class="ab-h"><span class="t">市场环境</span><span class="badge">${state.phase.label}</span></div>
              <div class="metrics">${s.analysis.market.metrics.map(m => `<div class="metric"><div class="metric-k">${m.k}</div><div class="metric-v" style="font-size:12.5px">${m.v}</div></div>`).join('')}</div>
              <div class="ai-read">${I.spark}<span>${s.analysis.market.read}</span></div>
            </div>
            <div class="analysis-block">
              <div class="ab-h"><span class="t">板块</span><span class="badge">${s.sector}</span></div>
              <div class="metrics">${s.analysis.sector.metrics.map(m => `<div class="metric"><div class="metric-k">${m.k}</div><div class="metric-v" style="font-size:12.5px">${m.v}</div></div>`).join('')}</div>
              <div class="ai-read">${I.spark}<span>${s.analysis.sector.read}</span></div>
            </div>
            <div class="analysis-block">
              <div class="ab-h"><span class="t">个股</span><span class="badge">日K · 成交量 · 均线 · 支撑压力</span></div>
              <div class="chart-wrap">
                <div class="chart-bar">
                  <div class="chart-legend">
                    <span><i style="background:#d8a13d"></i>MA5</span>
                    <span><i style="background:#5b8cff"></i>MA10</span>
                    <span><i style="background:#98a0ac"></i>MA20</span>
                  </div>
                  <div class="tf-group">
                    ${['1d', '1w', '60m'].map(t => `<button class="tf ${state.tf === t ? 'on' : ''}" data-act="tf" data-tf="${t}">${t === '1d' ? '日K' : t === '1w' ? '周K' : '60分'}</button>`).join('')}
                  </div>
                </div>
                <canvas id="kline" height="300" data-code="${s.code}"></canvas>
              </div>
              <div class="metrics" style="margin-top:12px">${s.analysis.stock.metrics.map(m => `<div class="metric"><div class="metric-k">${m.k}</div><div class="metric-v">${m.v}</div></div>`).join('')}</div>
              <div class="ai-read">${I.spark}<span>${s.analysis.stock.read}</span></div>
            </div>
            <div class="analysis-block">
              <div class="ab-h"><span class="t">资金</span><span class="badge">主力 · 大单 · 趋势</span></div>
              <div class="metrics">${s.analysis.funds.metrics.map(m => `<div class="metric"><div class="metric-k">${m.k}</div><div class="metric-v ${m.v.startsWith('+') ? 'up' : m.v.startsWith('-') ? 'down' : ''}">${m.v}</div></div>`).join('')}</div>
              <div class="ai-read">${I.spark}<span>${s.analysis.funds.read}</span></div>
            </div>
            <div class="analysis-block">
              <div class="ab-h"><span class="t">消息</span><span class="badge">新闻 · 公告 · 政策</span></div>
              ${s.analysis.news.length ? s.analysis.news.map(n => `
                <div class="news-item">
                  <span class="news-tag ${n.tagClass}">${n.tag}</span>
                  <div class="news-body"><div class="news-title">${n.title}</div><div class="news-meta">${n.meta}</div></div>
                </div>`).join('') : '<div class="muted2" style="font-size:12px">近期无重要消息。对短线而言，没有消息意味着价格与资金是唯一依据。</div>'}
            </div>
          </div>
        </div>

        <!-- 第三层：AI 交易计划 -->
        <div class="layer ${state.layers.l3 ? 'open' : ''}">
          <button class="layer-h" data-act="layer" data-layer="l3">
            <span class="layer-n">L3</span>
            <span><span class="layer-t">AI 交易计划</span>　<span class="layer-sub">关注 · 确认 · 风险 · 观点</span></span>
            <span class="layer-caret">${I.down}</span>
          </button>
          <div class="layer-b">
            <div class="plan-grid">
              <div class="plan-cell watch"><div class="plan-k"><i></i>关注条件</div><div class="plan-v">${s.plan.watch.v}</div><div class="plan-d">${s.plan.watch.d}</div></div>
              <div class="plan-cell confirm"><div class="plan-k"><i></i>确认条件</div><div class="plan-v">${s.plan.confirm.v}</div><div class="plan-d">${s.plan.confirm.d}</div></div>
              <div class="plan-cell stop"><div class="plan-k"><i></i>风险条件</div><div class="plan-v">${s.plan.risk.v}</div><div class="plan-d">${s.plan.risk.d}</div></div>
            </div>
            <div class="analysis-block">
              <div class="ab-h"><span class="t">AI 观点</span></div>
              <div style="font-size:12.5px;line-height:1.75;color:#c7cdd6">${s.plan.view}</div>
            </div>
            <div class="analysis-block">
              <div class="ab-h"><span class="t">风险</span></div>
              <div style="font-size:12.5px;line-height:1.75;color:#c7cdd6">${s.plan.risks}</div>
            </div>
            <div class="decision">
              <span class="decision-label">用户决定 · 最终交易决定权属于你</span>
              ${dec ? `<span class="decided">${I.check} 已选择：${dec}　<button class="btn btn-sm btn-ghost" data-act="decide" data-code="${s.code}" data-val="">重新选择</button></span>`
              : `<button class="btn btn-ai" data-act="decide" data-code="${s.code}" data-val="准备交易">准备交易</button>
                 <button class="btn" data-act="decide" data-code="${s.code}" data-val="继续观察">继续观察</button>
                 <button class="btn" data-act="decide" data-code="${s.code}" data-val="放弃机会">放弃机会</button>`}
            </div>
          </div>
        </div>

        <!-- 我的直觉 -->
        <div class="card" style="margin-top:14px">
          <div class="card-h">${I.brain}<span class="sec-title">我的直觉</span><span class="eyebrow">把「感觉」拆解成可验证的交易逻辑</span></div>
          <div class="card-b">
            <div class="think-input">
              <textarea id="intu-${s.code}" data-keep placeholder="例如：我感觉这只票很强。">${intu ? intu.text : ''}</textarea>
              <button class="btn btn-ai" data-act="intu" data-code="${s.code}">拆解直觉</button>
            </div>
            <div class="chips">
              ${['我感觉这只票很强。', '感觉要突破了。', '我觉得它涨得有点多了。', '直觉上不太敢碰。'].map(t => `<button class="chip" data-act="chip" data-target="intu-${s.code}" data-text="${t}">${t}</button>`).join('')}
            </div>
            ${intu ? renderIntuition(s, intu) : `<div style="margin-top:14px;font-size:11.5px;color:var(--text-4);line-height:1.6">AI 会把你的直觉拆成 7 个维度：板块、K线形态、成交量、市场情绪、资金、消息、位置，然后告诉你数据是支持还是冲突。目标不是否定你的直觉，而是让它逐渐变成你自己的交易系统。</div>`}
          </div>
        </div>

        <!-- AI × 我的判断 -->
        <div class="card" style="margin-top:14px">
          <div class="card-h">${I.spark}<span class="sec-title">AI × 我的判断</span><span class="eyebrow">分歧比一致更有价值</span></div>
          <div class="card-b">
            <div class="think-input">
              <textarea id="judg-${s.code}" data-keep placeholder="例如：我觉得它很强，但是涨得有点高。">${judg ? judg.text : ''}</textarea>
              <button class="btn btn-ai" data-act="judg" data-code="${s.code}">对比判断</button>
            </div>
            <div class="chips">
              ${['我觉得它很强，但是涨得有点高。', '板块不错，但我不确定个股。', '我想买，但害怕明天低开。', '我觉得该等回调。'].map(t => `<button class="chip" data-act="chip" data-target="judg-${s.code}" data-text="${t}">${t}</button>`).join('')}
            </div>
            ${judg ? renderJudgment(s, judg) : ''}
          </div>
        </div>
      </div>`;
  }

  /* ---------- 我的直觉：拆解 ---------- */
  function decompose(s) {
    const sec = sectorOf(s.sector) || { chg: 0, flow: 0 };
    const ex = DIM_EXTRA[s.code] || { shape: { v: '—', s: 'neu' }, pos: { v: '—', s: 'neu' } };
    const fund = s.analysis.funds.metrics[0].v;
    const tone = state.phase.verdict.tone;
    const news = s.analysis.news[0];
    return [
      { k: '板块', v: `${s.sector} 第 ${sectorRank(s.sector)} · ${pct(sec.chg)}`, s: sec.chg > 2.5 ? 'sup' : sec.chg > 0 ? 'neu' : 'con' },
      { k: 'K线形态', v: ex.shape.v, s: ex.shape.s },
      { k: '成交量', v: `量比 ${s.volumeRatio} · 换手 ${s.turnoverRate}%`, s: s.volumeRatio > 1.8 && s.turnoverRate < 20 ? 'sup' : s.turnoverRate >= 20 ? 'con' : 'neu' },
      { k: '市场情绪', v: `${state.phase.verdict.text} · ${CYCLE_STAGES[state.phase.verdict.cycleIdx]}`, s: tone === 'strong' ? 'sup' : tone === 'neutral' ? 'neu' : 'con' },
      { k: '资金', v: `主力 ${fund}`, s: fund.startsWith('+') ? (parseFloat(fund.replace('+', '')) > 1 ? 'sup' : 'neu') : 'con' },
      { k: '消息', v: news ? `${news.tag} · ${news.title.slice(0, 12)}…` : '近期无重要消息', s: news ? (news.tag === '政策' ? 'sup' : 'neu') : 'neu' },
      { k: '位置', v: ex.pos.v, s: ex.pos.s }
    ];
  }

  function renderIntuition(s, intu) {
    const dims = decompose(s);
    const sup = dims.filter(d => d.s === 'sup').length, con = dims.filter(d => d.s === 'con').length;
    const verdict = con === 0 && sup >= 3 ? ['sup', '🟢 支持', `${dims.filter(d => d.s === 'sup').map(d => d.k).join('、')} 均支持你的判断。`]
      : con > 0 && sup > 0 ? ['con', '🟡 存在冲突', `${dims.filter(d => d.s === 'sup').map(d => d.k).join('、')} 支持你的感觉，但 ${dims.filter(d => d.s === 'con').map(d => d.k).join('、')} 暂时没有同步确认。`]
        : ['con', '🟠 数据不支持', `${dims.filter(d => d.s === 'con').map(d => d.k).join('、')} 与你的直觉方向相反。`];
    return `
      <div class="intuition-out">
        <div class="eyebrow" style="margin-bottom:9px">你的直觉 → 7 个可验证维度</div>
        <div class="decomp">
          ${dims.map(d => `<div class="dc"><div class="dc-k">${d.k}</div><div class="dc-v">${d.v}</div>
            <div class="dc-s ${d.s}"><i></i>${d.s === 'sup' ? '支持' : d.s === 'con' ? '冲突' : '中性'}</div></div>`).join('')}
        </div>
        <div class="ai-read" style="margin-top:13px">${I.spark}<span><b>直觉与数据：${verdict[1]}</b><br>${verdict[2]}</span></div>
        <div class="behavior-alert">${I.brain}
          <div>
            <div class="t">这次直觉，值得记下来</div>
            <div class="d">你说的是「${intu.text || '（未填写）'}」。AI 已把这次直觉与 7 个维度的数据一起归档。当同类场景累计到 20 次，就能算出你的直觉在哪些维度上最准 —— 那就是你交易系统的雏形。</div>
          </div>
        </div>
      </div>`;
  }

  /* ---------- AI × 我的判断 ---------- */
  function renderJudgment(s, judg) {
    const t = judg.text || '';
    const bull = /强|看多|不错|想买|突破|会涨|机会/.test(t);
    const high = /高|贵|追高|涨太|涨得多|畏高|回调|低开/.test(t);
    const bear = /弱|看空|不行|要跌|不敢|风险大/.test(t);
    const aiBull = s.status === 'opp';

    const mine = bull && high ? '看多，但畏高' : bull ? '偏多' : bear ? '偏空 / 不敢参与' : high ? '认为位置偏高' : '尚不明确';
    const aiView = aiBull ? '偏多（风险可定义）' : s.status === 'anom' ? '不参与（风险无法定义）' : s.status === 'risk' ? '偏空（原逻辑失效）' : '中性（无信号）';

    let agree, diff, remind;
    if (aiBull && bull && high) {
      agree = '板块与个股强度均较高，且都认为这是一个「强」的标的。';
      diff = `AI 认为当前风险可定义（风险位 ${s.structure.risk}，距现价 ${((s.price - parseFloat(s.structure.risk)) / s.price * 100).toFixed(1)}%）；你认为当前位置偏高。分歧不在方向，而在<b>如何衡量高</b>。`;
      remind = `你过去存在因为畏高而错过右侧机会的行为模式：近 20 次同类场景中出现 14 次，其中 9 次在之后 3 个交易日内继续上涨。这不构成买入建议，只是让你知道自己此刻的判断可能受到什么影响。`;
    } else if (aiBull && bear) {
      agree = '你和 AI 都认同需要控制风险，这一点没有分歧。';
      diff = 'AI 认为当前结构是右侧确认且风险位清晰，你倾向于回避。分歧在于「确认」的标准。';
      remind = '你的谨慎在退潮期救过你两次。但在启动期，过度谨慎的代价是错过。当前周期是' + CYCLE_STAGES[state.phase.verdict.cycleIdx] + '。';
    } else if (!aiBull && bull) {
      agree = '个股短期确实强势，这一点客观存在。';
      diff = `AI 不参与的理由不是「不够强」，而是<b>风险无法定义</b>：${s.structure.risk === '无法定义' ? '最近支撑距现价超过 12%' : '当前结构不满足你的风险管理要求'}。`;
      remind = '这类标的最容易带来「错过感」。但你的交易系统里有一条硬约束：没有明确风险位置的机会不参与。跳过它是执行系统，不是失误。';
    } else {
      agree = '你和 AI 目前的方向判断基本一致。';
      diff = '暂无明显分歧。当双方一致时，反而要小心是否都忽略了同一个风险。';
      remind = '一致不代表正确。建议至少确认一次风险位置是否仍然有效。';
    }

    return `
      <div class="compare">
        <div class="cmp-cell"><div class="cmp-k">AI 观点</div><div class="cmp-v"><b>${aiView}</b><br><span class="muted">${s.oneLiner}</span></div></div>
        <div class="cmp-cell"><div class="cmp-k">我的判断</div><div class="cmp-v"><b>${mine}</b><br><span class="muted">「${t || '（未填写）'}」</span></div></div>
        <div class="cmp-cell cmp-full"><div class="cmp-k agree">一致点</div><div class="cmp-v">${agree}</div></div>
        <div class="cmp-cell cmp-full"><div class="cmp-k conflict">分歧点</div><div class="cmp-v">${diff}</div></div>
      </div>
      <div class="behavior-alert">${I.warn}
        <div><div class="t">AI 提醒 · 基于你的历史行为</div><div class="d">${remind}</div></div>
      </div>
      <div class="final-say">最终交易决定权属于 <b>你</b>。AI 的作用是让你从「我感觉」走向「我知道为什么」。</div>`;
  }

  /* ==========================================================================
     K 线绘制
     ========================================================================== */
  function ma(data, n, i) {
    if (i < n - 1) return null;
    let s = 0; for (let k = i - n + 1; k <= i; k++) s += data[k].close;
    return s / n;
  }

  function drawKline(cv) {
    const code = cv.dataset.code, s = STOCKS[code];
    if (!s) return;
    let data = s.kline;
    if (state.tf === '1w') {
      const w = [];
      for (let i = 0; i < data.length; i += 3) {
        const g = data.slice(i, i + 3); if (!g.length) break;
        w.push({ date: g[0].date, open: g[0].open, close: g[g.length - 1].close, high: Math.max(...g.map(x => x.high)), low: Math.min(...g.map(x => x.low)), volume: g.reduce((a, x) => a + x.volume, 0) });
      }
      data = w;
    } else if (state.tf === '60m') {
      data = data.slice(-14);
    }

    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth || 640, H = 300;
    cv.width = W * dpr; cv.height = H * dpr;
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);

    const padL = 8, padR = 54, padT = 12;
    const priceH = H * 0.70, volTop = priceH + 16, volH = H - volTop - 20;
    const iw = W - padL - padR;
    const slot = iw / data.length, bw = Math.max(2, Math.min(9, slot * 0.62));

    const sup = parseFloat((s.analysis.stock.metrics.find(m => m.k === '支撑位') || {}).v);
    const res = parseFloat((s.analysis.stock.metrics.find(m => m.k === '压力位') || {}).v);
    let lo = Math.min(...data.map(d => d.low)), hi = Math.max(...data.map(d => d.high));
    if (!isNaN(sup)) lo = Math.min(lo, sup); if (!isNaN(res)) hi = Math.max(hi, res);
    const pad = (hi - lo) * 0.07; lo -= pad; hi += pad;
    const Y = v => padT + (hi - v) / (hi - lo) * (priceH - padT);
    const X = i => padL + slot * i + slot / 2;

    /* grid */
    c.strokeStyle = '#1b1f26'; c.lineWidth = 1;
    for (let k = 0; k <= 4; k++) {
      const y = padT + (priceH - padT) * k / 4;
      c.beginPath(); c.moveTo(padL, y + .5); c.lineTo(W - padR, y + .5); c.stroke();
      c.fillStyle = '#464c56'; c.font = '10px ui-monospace, monospace'; c.textAlign = 'left';
      c.fillText((hi - (hi - lo) * k / 4).toFixed(2), W - padR + 6, y + 3.5);
    }

    /* support / resistance */
    const line = (v, color, label) => {
      if (isNaN(v)) return;
      c.save(); c.setLineDash([3, 3]); c.strokeStyle = color; c.lineWidth = 1;
      c.beginPath(); c.moveTo(padL, Y(v) + .5); c.lineTo(W - padR, Y(v) + .5); c.stroke(); c.restore();
      c.fillStyle = color; c.font = '9.5px ui-monospace, monospace'; c.textAlign = 'left';
      c.fillText(label, padL + 4, Y(v) - 4);
    };
    line(res, 'rgba(232,87,95,.55)', `压力 ${res}`);
    line(sup, 'rgba(35,179,126,.55)', `支撑 ${sup}`);

    /* candles */
    data.forEach((d, i) => {
      const up = d.close >= d.open;
      const col = up ? '#e8575f' : '#23b37e';
      const x = X(i);
      c.strokeStyle = col; c.lineWidth = 1;
      c.beginPath(); c.moveTo(x + .5, Y(d.high)); c.lineTo(x + .5, Y(d.low)); c.stroke();
      const yo = Y(d.open), yc = Y(d.close);
      const top = Math.min(yo, yc), h = Math.max(1.2, Math.abs(yc - yo));
      if (up) { c.fillStyle = '#0e1013'; c.fillRect(x - bw / 2, top, bw, h); c.strokeRect(x - bw / 2 + .5, top + .5, bw - 1, h - 1); }
      else { c.fillStyle = col; c.fillRect(x - bw / 2, top, bw, h); }
    });

    /* MA lines */
    [[5, '#d8a13d'], [10, '#5b8cff'], [20, '#98a0ac']].forEach(([n, col]) => {
      c.strokeStyle = col; c.lineWidth = 1.1; c.beginPath(); let started = false;
      data.forEach((d, i) => {
        const v = ma(data, n, i); if (v === null) return;
        if (!started) { c.moveTo(X(i), Y(v)); started = true; } else c.lineTo(X(i), Y(v));
      });
      c.stroke();
    });

    /* last price marker */
    const last = data[data.length - 1];
    const lc = last.close >= last.open ? '#e8575f' : '#23b37e';
    c.fillStyle = lc; c.fillRect(W - padR, Y(last.close) - 8, padR, 16);
    c.fillStyle = '#0a0b0d'; c.font = '600 10px ui-monospace, monospace'; c.textAlign = 'center';
    c.fillText(last.close.toFixed(2), W - padR + padR / 2, Y(last.close) + 3.5);

    /* volume */
    const vmax = Math.max(...data.map(d => d.volume));
    c.fillStyle = '#464c56'; c.font = '9.5px ui-monospace, monospace'; c.textAlign = 'left';
    c.fillText('VOL', padL + 2, volTop - 4);
    data.forEach((d, i) => {
      const up = d.close >= d.open;
      c.fillStyle = up ? 'rgba(232,87,95,.55)' : 'rgba(35,179,126,.55)';
      const h = Math.max(1, d.volume / vmax * volH);
      c.fillRect(X(i) - bw / 2, volTop + volH - h, bw, h);
    });

    /* date axis */
    c.fillStyle = '#464c56'; c.font = '9.5px ui-monospace, monospace'; c.textAlign = 'center';
    [0, Math.floor(data.length / 2), data.length - 1].forEach(i => { if (data[i]) c.fillText(data[i].date, X(i), H - 5); });
  }

  function mountCharts() { $$('canvas#kline').forEach(drawKline); }

  /* ==========================================================================
     AI Radar
     ========================================================================== */
  const LV = { opp: ['lv-opp', '机会'], attn: ['lv-attn', '注意'], anom: ['lv-anom', '异常'], risk: ['lv-risk', '风险'] };

  function renderRadar() {
    const f = state.radarFilter;
    const list = state.events.filter(e => f === 'all' || e.lv === f);
    const wlN = Local.all().watchlist.length, posN = Local.all().positions.length;
    return `
      <div class="radar-h">
        <div class="radar-title">${I.radar}<span class="sec-title">AI 实时雷达</span>
          <span class="radar-live"><i></i>${state.live ? '实时' : '离线'}</span></div>
        <div class="radar-scan">正在监控：指数 · 板块 · 个股 · 成交量 · 资金 · K线 · 市场情绪${wlN ? ` · 自选 ${wlN} 只` : ''}${posN ? ` · 持仓 ${posN} 只` : ''}</div>
      </div>
      <div class="radar-filters">
        ${[['all', '全部'], ['opp', '机会'], ['attn', '注意'], ['anom', '异常'], ['risk', '风险']].map(([k, l]) =>
      `<button class="rf ${f === k ? 'on' : ''}" data-act="radar-filter" data-lv="${k}">${l}</button>`).join('')}
      </div>
      <div class="radar-body">
        ${list.length ? list.map(e => `
          <div class="ev ${LV[e.lv][0]} ${e.fresh ? 'new' : ''}" ${e.code ? `data-act="stock" data-code="${e.code}"` : ''}>
            <div class="ev-top">
              <span class="ev-time">${fmtTime(e.t)}</span>
              <span class="ev-dot"></span>
              <span class="ev-target">${e.target}</span>
              <span class="ev-lv">${LV[e.lv][1]}</span>
            </div>
            <div class="ev-text">${e.text}</div>
          </div>`).join('')
        : `<div class="radar-empty">${state.simTime < 570 ? '开盘前，AI 正在预扫描全市场…' : '当前筛选条件下没有事件'}</div>`}
      </div>`;
  }

  /* ==========================================================================
     Toast — AI 主动提醒
     ========================================================================== */
  function toast(e) {
    const id = 'tst' + (++state.toastSeq);
    const el = document.createElement('div');
    el.className = `toast ${LV[e.lv][0]}`;
    el.id = id;
    el.innerHTML = `
      <div class="toast-h">
        <span class="ai-mini">AI 主动提醒</span>
        <span class="tgt">${e.target}</span>
        <button class="cls" data-act="toast-close" data-id="${id}">×</button>
      </div>
      <div class="toast-b">${e.text}</div>
      ${e.code ? `<div class="toast-act"><button class="btn btn-sm btn-ai" data-act="stock" data-code="${e.code}">查看机会</button><button class="btn btn-sm" data-act="toast-close" data-id="${id}">稍后</button></div>` : ''}`;
    $('#toasts').appendChild(el);
    setTimeout(() => closeToast(id), 9000);
  }

  function closeToast(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  }

  /* ==========================================================================
     Chat
     ========================================================================== */
  function renderChat() {
    return `
      <div class="chat-h">
        ${I.chat}
        <div class="t">AI 交易助手</div>
        <div class="s">已接入市场 · 板块 · 你的画像</div>
        <button class="icon-btn" data-act="chat-toggle">${I.x}</button>
      </div>
      <div class="chat-body" id="chatBody">
        ${state.chatLog.length ? state.chatLog.map(m => `
          <div class="msg ${m.role}">
            <div class="msg-av">${m.role === 'ai' ? 'AI' : USER_PROFILE.initial}</div>
            <div class="msg-txt">${m.text}</div>
          </div>`).join('') : `
          <div class="msg ai"><div class="msg-av">AI</div><div class="msg-txt">
            我在盯盘。当前判断：<b class="hl">${state.phase.verdict.text}</b>，周期 <b>${CYCLE_STAGES[state.phase.verdict.cycleIdx]}</b>。
            <span class="ln">${state.phase.strategy.main}</span>
            <span class="ln">符合你交易风格的机会：<b>${getOpportunities().length} 只</b>。有什么想问的？</span>
          </div></div>`}
      </div>
      <div class="chat-quick">${CHAT_QUICK.map(q => `<button class="chip" data-act="chat-quick" data-q="${q}">${q}</button>`).join('')}</div>
      <div class="chat-in">
        <textarea id="chatInput" data-keep rows="1" placeholder="用自然语言问我，比如「我感觉它很强但涨高了」"></textarea>
        <button class="send" data-act="chat-send">${I.send}</button>
      </div>`;
  }

  function chatReply(q) {
    const hit = CHAT_INTENTS.find(it => it.keys.some(k => q.includes(k)));
    return hit ? hit.reply() : CHAT_FALLBACK();
  }

  function sendChat(text) {
    if (!text || !text.trim()) return;
    const q = text.trim();
    state.chatLog.push({ role: 'me', text: q });
    paintChat();
    const body = $('#chatBody');
    const typing = document.createElement('div');
    typing.className = 'msg ai';
    typing.innerHTML = `<div class="msg-av">AI</div><div class="msg-txt" style="padding:4px 8px"><div class="typing"><i></i><i></i><i></i></div></div>`;
    body.appendChild(typing);
    body.scrollTop = body.scrollHeight;

    const push = txt => { state.chatLog.push({ role: 'ai', text: txt }); paintChat(); };

    /* 优先请求真实大模型（后端 /api/chat，会把当前真实行情快照作为上下文注入）；
     * 未配置 key（501 NO_KEY）或调用失败时，回退到本地话术，保证助手始终可用。 */
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ q }),
    })
      .then(r => r.json().then(j => ({ ok: r.ok, j })).catch(() => ({ ok: false, j: {} })))
      .then(({ ok, j }) => push(ok && j.reply ? j.reply : chatReply(q)))
      .catch(() => push(chatReply(q)));
  }

  function paintChat() {
    $('#chat').innerHTML = renderChat();
    const b = $('#chatBody'); if (b) b.scrollTop = b.scrollHeight;
  }

  /* ==========================================================================
     Render orchestration
     ========================================================================== */
  const VIEWS = {
    dashboard: viewDashboard, screener: viewScreener, market: viewMarket,
    watchlist: viewWatchlist, positions: viewPositions, review: viewReview, stock: viewStock
  };

  function renderView() {
    const ws = $('#workspace');
    const keep = {};
    $$('[data-keep]', ws).forEach(el => { if (el.id) keep[el.id] = el.value; });
    const focusId = document.activeElement && document.activeElement.id;
    const sc = ws.scrollTop;
    ws.innerHTML = (VIEWS[state.view] || viewDashboard)();
    Object.keys(keep).forEach(id => { const el = ws.querySelector('#' + id); if (el) el.value = keep[id]; });
    ws.scrollTop = sc;
    if (focusId) { const el = ws.querySelector('#' + focusId); if (el) el.focus(); }
    mountCharts();
  }

  function paintAll() {
    $('#nav').innerHTML = renderNav();
    $('#tabbar').innerHTML = renderTabBar();
    $('#topbar').innerHTML = renderTopbar();
    const ts = $('#tickerSm'); if (ts) ts.innerHTML = renderTickerSm();
    /* 离线提示：只有在「确实尝试过但取不到行情」时才出现，
     * 避免首屏加载的一瞬间闪一下。数字是示例数据时必须让人看出来。 */
    const ob = $('#offlineBar');
    if (ob) {
      const off = state.liveTried && !state.live;
      ob.className = 'offline-bar' + (off ? ' on' : '');
      ob.innerHTML = off
        ? `${I.warn}<span>没有连接到行情服务，当前页面显示的是<b>离线示例数据</b>，请不要据此做任何真实决策。请确认电脑上那个服务窗口还开着。</span>`
        : '';
    }
    const rb = $('#radar').querySelector('.radar-body');
    const rsc = rb ? rb.scrollTop : 0;
    $('#radar').innerHTML = renderRadar();
    const rb2 = $('#radar').querySelector('.radar-body'); if (rb2) rb2.scrollTop = rsc;
    renderView();
  }

  /* ==========================================================================
     关于「盘中模拟」
     --------------------------------------------------------------------------
     这里原来是原型阶段的模拟引擎：一个 800ms 定时器推进 state.simTime，
     驱动价格路径和雷达事件。数据接真实行情后，顶栏的播放/倍速/重置按钮
     已经移除 —— 在真实数据上再放一个「模拟播放」只会让人误以为在看实盘。
     现在时间来自后端快照（state.simTime = 当日分钟数），页面每 60s 拉一次新数据。
     ========================================================================== */

  /* ==========================================================================
     Events
     ========================================================================== */
  function go(view) {
    state.view = view; state.cyclePeek = null;
    if (window.innerWidth <= 900) { state.navOpen = false; syncDrawers(); }
    paintAll();
    $('#workspace').scrollTop = 0;
  }

  function openStock(code) {
    if (state.view !== 'stock') state.prevView = state.view;
    state.stockCode = code; state.view = 'stock';
    state.layers = { l2: true, l3: true };
    if (window.innerWidth <= 1120) { state.radarOpen = false; syncDrawers(); }
    paintAll();
    $('#workspace').scrollTop = 0;
  }

  function syncDrawers() {
    $('#nav').classList.toggle('open', state.navOpen);
    $('#radar').classList.toggle('open', state.radarOpen);
    $('#scrim').classList.toggle('on', state.navOpen || state.radarOpen);
  }

  /* ==========================================================================
     私人数据的录入动作（自选 / 持仓 / 交易记录 / 个人设定）
     ========================================================================== */
  /* 轻量操作反馈。与雷达的「AI 主动提醒」区分开：这里只是我们自己的操作结果。 */
  function flash(text, kind) {
    const box = $('#toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast flash';
    el.innerHTML = `
      <div class="toast-h">
        <span class="ai-mini">${kind === 'err' ? '未保存' : '已生效'}</span>
        <span class="tgt">${kind === 'err' ? '请检查输入' : '本机已保存'}</span>
      </div>
      <div class="toast-b">${text}</div>`;
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, 3800);
  }

  function doRefresh() {
    const btn = $('[data-act="refresh"]');
    if (btn) { btn.classList.add('busy'); btn.disabled = true; }
    const done = () => {
      if (Local.all().watchlist.length || Local.all().positions.length) Local.fetchQuotes(true);
      if (btn) { btn.classList.remove('busy'); btn.disabled = false; }
    };
    if (window.__liveRefresh) window.__liveRefresh().then(done);
    else { paintAll(); done(); }
  }

  function editAiLoad() {
    const cur = aiLoadPct();
    const v = window.prompt('AI 参与度（0–100 的整数）。这是你的个人设定，不是系统测算出来的数字。', String(cur));
    if (v === null) return;
    const n = parseInt(v, 10);
    if (!isFinite(n) || n < 0 || n > 100) { flash('请输入 0 到 100 之间的整数。', 'err'); return; }
    Local.setAiLoad(n);
    paintAll();
    flash(`AI 参与度已设为 ${n}%。`);
  }

  const clearInputs = ids => ids.forEach(id => { const el = $('#' + id); if (el) el.value = ''; });

  function addWatchFromForm() {
    const raw = ($('#wlCodes') || {}).value || '';
    const codes = raw.split(/[，,\s、]+/).map(s => s.trim()).filter(Boolean);
    if (!codes.length) { flash('请先填入股票代码，多个之间用逗号分隔。', 'err'); return; }
    const bad = codes.filter(c => !/^\d{6}$/.test(c));
    if (bad.length) { flash(`这些不是 6 位股票代码：${bad.join('、')}`, 'err'); return; }
    const added = Local.addWatch(codes);
    clearInputs(['wlCodes']);
    paintAll();
    const dup = codes.length - added.length;
    flash(`已加入 ${added.length} 只${dup ? `，另有 ${dup} 只本来就在自选里` : ''}。行情稍后自动补齐。`);
  }

  function toggleWatch(code) {
    if (Local.has(code)) { Local.removeWatch(code); flash(`已从自选移除 ${code}。`); }
    else { Local.addWatch([code]); flash(`已把 ${code} 加入自选，行情稍后自动补齐。`); }
    paintAll();
  }

  function addPositionFromForm() {
    const code = (($('#posCode') || {}).value || '').trim();
    const cost = parseFloat(($('#posCost') || {}).value);
    const shares = parseInt(($('#posShares') || {}).value, 10);
    if (!/^\d{6}$/.test(code)) { flash('股票代码需要是 6 位数字。', 'err'); return; }
    if (!(cost > 0)) { flash('成本价要大于 0。', 'err'); return; }
    if (!(shares > 0)) { flash('数量要大于 0。', 'err'); return; }
    Local.addPosition({
      code, cost, shares,
      buyDate: (($('#posDate') || {}).value || '').trim(),
      reason: (($('#posReason') || {}).value || '').trim(),
    });
    clearInputs(['posCode', 'posCost', 'posShares', 'posDate', 'posReason']);
    paintAll();
    flash(`已保存 ${code} 的持仓。行情稍后自动补齐。`);
  }

  function addTradeFromForm() {
    const code = (($('#trCode') || {}).value || '').trim();
    const price = parseFloat(($('#trPrice') || {}).value);
    if (!/^\d{6}$/.test(code)) { flash('股票代码需要是 6 位数字。', 'err'); return; }
    if (!(price > 0)) { flash('成交价要大于 0。', 'err'); return; }
    Local.addTrade({
      date: (($('#trDate') || {}).value || '').trim(),
      code,
      side: ($('#trSide') || {}).value === 'sell' ? 'sell' : 'buy',
      price,
      shares: parseInt(($('#trShares') || {}).value, 10) || 0,
      reason: (($('#trReason') || {}).value || '').trim(),
      planned: ($('#trPlanned') || {}).value !== '0',
      result: (($('#trResult') || {}).value || '').trim(),
    });
    clearInputs(['trDate', 'trCode', 'trPrice', 'trShares', 'trReason', 'trResult']);
    paintAll();
    flash(`已记录 ${code} 的这笔交易。`);
  }

  function loadDemoData() {
    Local.loadDemo();
    paintAll();
    flash('已载入示例数据，仅供看版式，<b>不是你的真实记录</b>。可在列表里逐条删除，或用左侧导航底部的「清空本机数据」一键清除。');
  }

  function clearLocalData() {
    if (!window.confirm('清空本机保存的自选、持仓、交易记录？此操作不可撤销。')) return;
    Local.clearAll();
    paintAll();
    flash('已清空本机保存的私人数据，页面回到空态。');
  }

  function bind() {
    document.addEventListener('click', ev => {
      const t = ev.target.closest('[data-act]');
      if (!t) return;
      const a = t.dataset.act;

      switch (a) {
        case 'nav': go(t.dataset.view); break;
        case 'tab': go(t.dataset.view); break;
        case 'stock': ev.stopPropagation(); openStock(t.dataset.code); break;
        case 'back': go(state.prevView || 'dashboard'); break;
        case 'layer': state.layers[t.dataset.layer] = !state.layers[t.dataset.layer]; renderView(); break;
        case 'tf': state.tf = t.dataset.tf; renderView(); break;
        case 'decide':
          if (t.dataset.val) state.decisions[t.dataset.code] = t.dataset.val;
          else delete state.decisions[t.dataset.code];
          renderView(); break;
        case 'cycle':
          state.cyclePeek = state.cyclePeek === +t.dataset.idx ? null : +t.dataset.idx;
          renderView(); break;
        case 'refresh': doRefresh(); break;
        case 'form':
          state.forms[t.dataset.form] = !state.forms[t.dataset.form];
          renderView(); break;
        case 'ai-load': editAiLoad(); break;
        case 'data-clear': clearLocalData(); break;
        case 'demo-load': loadDemoData(); break;
        case 'watch-add': addWatchFromForm(); break;
        case 'watch-toggle': toggleWatch(t.dataset.code); break;
        case 'pos-add': addPositionFromForm(); break;
        case 'pos-del': ev.stopPropagation(); Local.removePosition(t.dataset.code); paintAll(); flash('已删除该笔持仓。'); break;
        case 'trade-add': addTradeFromForm(); break;
        case 'trade-del': ev.stopPropagation(); Local.removeTrade(+t.dataset.idx); paintAll(); flash('已删除该笔交易记录。'); break;
        case 'radar-filter': state.radarFilter = t.dataset.lv; $('#radar').innerHTML = renderRadar(); break;
        case 'nav-toggle': state.navOpen = !state.navOpen; state.radarOpen = false; syncDrawers(); break;
        case 'radar-toggle': state.radarOpen = !state.radarOpen; state.navOpen = false; syncDrawers(); break;
        case 'scrim': state.navOpen = state.radarOpen = false; syncDrawers(); break;
        case 'chat-toggle':
          state.chatOpen = !state.chatOpen;
          $('#chat').classList.toggle('open', state.chatOpen);
          $('#chatFab').style.display = state.chatOpen ? 'none' : 'flex';
          if (state.chatOpen) { paintChat(); const i = $('#chatInput'); if (i) i.focus(); }
          break;
        case 'chat-send': sendChat($('#chatInput').value); break;
        case 'chat-quick': sendChat(t.dataset.q); break;
        case 'opt':
          state.screener.types[t.dataset.key] = !state.screener.types[t.dataset.key];
          renderView(); break;
        case 'style-toggle': state.screener.styleFilter = !state.screener.styleFilter; renderView(); break;
        case 'watch-del':
          ev.stopPropagation();
          Local.removeWatch(t.dataset.code);
          paintAll();
          flash(`已从自选移除 ${t.dataset.code}。`);
          break;
        case 'chip': {
          const ta = $('#' + t.dataset.target);
          if (ta) { ta.value = t.dataset.text; ta.focus(); }
          break;
        }
        case 'intu': {
          const code = t.dataset.code, ta = $('#intu-' + code);
          state.intuitions[code] = { text: ta ? ta.value : '' };
          renderView(); break;
        }
        case 'judg': {
          const code = t.dataset.code, ta = $('#judg-' + code);
          state.judgments[code] = { text: ta ? ta.value : '' };
          renderView(); break;
        }
        case 'toast-close': closeToast(t.dataset.id); break;
        case 'sector': go('market'); break;
      }
    });

    document.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' && !ev.shiftKey && ev.target.id === 'chatInput') {
        ev.preventDefault(); sendChat(ev.target.value); ev.target.value = '';
      }
      if (ev.key === 'Escape') { state.navOpen = state.radarOpen = false; syncDrawers(); }
    });

    let rt;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(mountCharts, 140); });

    /* 私人标的的行情到达后局部重绘（由 local.js 在 /api/quote 返回时派发） */
    window.addEventListener('atd:quotes', () => {
      if (state.view === 'watchlist' || state.view === 'positions') renderView();
    });
  }

  /* ==========================================================================
     Init
     ========================================================================== */
  function init() {
    syncStocks();
    $('#chat').innerHTML = renderChat();
    paintAll();
    bind();
    /* 实时数据由 live.js 拉取并覆盖；私人标的（自选/持仓）的行情由 local.js 单独拉。 */
  }

  return { init, state, getOpportunities, go, openStock, paint: paintAll };
})();
window.App = App;

document.addEventListener('DOMContentLoaded', App.init);
