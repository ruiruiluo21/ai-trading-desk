/* ==========================================================================
 * chat.js — AI 助手接真实大模型
 *
 * 原先前端 AI 助手只是「关键词匹配 + 固定话术」（CHAT_INTENTS），
 * 这里把它接成真实大模型调用，并把当前真实行情快照作为上下文注入，
 * 使它能针对「我的持仓/今天的主线/这只票能不能进」这类问题给出有依据的回答。
 *
 * 配置优先级：环境变量 > server/.llm.json（便于非技术用户直接改文件）
 *   LLM_API_KEY / LLM_BASE_URL / LLM_MODEL / LLM_MAX_TOKENS
 * 兼容任何 OpenAI 协议的服务（OpenAI / DeepSeek / 通义 / Kimi / 自建代理等）。
 * 未配置 key 时返回 NO_KEY，前端自动回退到本地话术，不影响其他功能。
 * ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');

const CFG_PATH = process.env.LLM_CONFIG || path.join(__dirname, '..', '.llm.json');

function loadCfg() {
  let f = {};
  try { f = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8')); } catch { /* 无配置文件则只用环境变量 */ }
  return {
    key: process.env.LLM_API_KEY || f.key || '',
    base: (process.env.LLM_BASE_URL || f.base || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: process.env.LLM_MODEL || f.model || 'gpt-4o-mini',
    maxTokens: +(process.env.LLM_MAX_TOKENS || f.maxTokens || 800),
  };
}

const enabled = () => !!loadCfg().key;

const BASE_SYS = `你是「A股 AI 交易工作台」的专属策略助手，服务的是一位 A 股短线交易者。

她的交易系统：右侧交易、只做强趋势、题材敏感；风险管控制约好，但容易因为短期涨幅大而畏高、错过右侧机会；AI 参与度高，最终决策权归她本人。

回答要求：
1. 直接给结论和可执行动作（看什么、哪个位置、什么条件算确认、什么条件算失效），不要客套和铺垫。
2. 只依据下面提供的真实数据说话；数据里没有的不要编造，明确说「数据不足」，绝不虚构数字。
3. 风险位置必须可定义（支撑位/失效位），否则建议等待，而不是「小仓试试」。
4. 简洁：默认 150 字以内，能用分点就用分点。
5. 不预测具体涨跌、不承诺收益。`;

function buildSystem(bundle) {
  if (!bundle) return BASE_SYS;
  const m = bundle.meta || {};
  const tl = (bundle.MARKET_TIMELINE || [])[0] || {};
  const b = tl.breadth || {};
  const idx = (tl.indices || []).map(i => `${i.name} ${i.value}（${i.chg >= 0 ? '+' : ''}${i.chg}%）`).join('，');
  const secs = (bundle.SECTORS || []).slice(0, 6)
    .map(s => `${s.name} ${s.chg >= 0 ? '+' : ''}${s.chg}%（成交 ${s.amount} 亿${s.leadName ? `，领涨 ${s.leadName}` : ''}）`)
    .join('；');
  const stocks = Object.values(bundle.STOCKS || {}).slice(0, 8)
    .map(s => `${s.name}(${s.code}) ${s.changePct >= 0 ? '+' : ''}${s.changePct}% ${s.statusText || ''}｜支撑 ${s.structure && s.structure.risk}｜板块 ${s.sector}`)
    .join('；');

  return `${BASE_SYS}

【当前市场快照 · 真实行情 · ${m.cnTime || ''}${m.marketOpen ? '（盘中）' : '（已收盘）'}】
指数：${idx || '数据不足'}
全市场宽度（共 ${b.total} 只）：涨 ${b.up} / 跌 ${b.down}，涨停 ${b.limitUp} / 跌停 ${b.limitDown}，成交额 ${b.turnover} 亿
周期判断：${tl.label}（${verdictSummary(tl)}）
主线板块：${secs || '数据不足'}
AI 今日关注标的：${stocks || '数据不足'}`;
}

function verdictSummary(tl) {
  const v = tl.verdict || {};
  return [v.summary, v.flow].filter(Boolean).join(' · ') || '—';
}

async function chat(question, bundle) {
  const c = loadCfg();
  if (!c.key) { const e = new Error('未配置大模型 API Key'); e.code = 'NO_KEY'; throw e; }

  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(`${c.base}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${c.key}` },
      body: JSON.stringify({
        model: c.model,
        messages: [
          { role: 'system', content: buildSystem(bundle) },
          { role: 'user', content: String(question || '').slice(0, 1200) },
        ],
        temperature: 0.6,
        max_tokens: c.maxTokens,
      }),
      signal: ctrl.signal,
    });
    clearTimeout(tid);
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (j.error && (j.error.message || j.error.code)) || `HTTP ${res.status}`;
      throw new Error(`模型调用失败：${msg}`);
    }
    const txt = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    if (!txt) throw new Error('模型返回内容为空');
    return String(txt).trim();
  } catch (e) {
    clearTimeout(tid);
    if (e.name === 'AbortError') throw new Error('模型响应超时');
    throw e;
  }
}

module.exports = { chat, enabled, loadCfg, CFG_PATH };
