'use strict';
// 计价引擎：单价表（元/百万 token）+ 成本计算
// 单价可在 config/plans.json 的 priceOverrides 里覆盖

const DEFAULT_PRICING = {
  // 元 / 百万 tokens。cacheRead: 缓存命中输入价；
  // cacheWrite 有核实的公开价则明确记录，缺省按输入价计，可被 priceOverrides 覆盖。
  // 2026-10-23 按官方定价页更新：GLM 不变、新增 FlashX；MiniMax M3 永久 5 折（4.2/16.8→2.1/8.4）、
  // 新增 M3.1-Flash；DeepSeek 改分时计价（取空闲/高峰均值折算，高峰为工作日 9-12 / 14-18 点）
  // Google AI Studio 标准美元价按 7.2 折为人民币，见 config/prices.source.json。
  'gpt-6.3-astra': { in: 57.6, out: 288, cacheRead: 2.88, cacheWrite: 72 }, // OpenAI Standard 短上下文，30 分钟缓存写入
  'gemini-4-neon': { in: 21.6, out: 108, cacheRead: 1.08 },
  'gemini-4-hydrogen': { in: 10.8, out: 54, cacheRead: 0.54 },
  'glm-5.3':        { in: 8,   out: 28,  cacheRead: 2 },
  'glm-5.2':        { in: 8,   out: 28,  cacheRead: 2 },
  'glm-5.3-flash':  { in: 0.8, out: 2.8, cacheRead: 0.23 },
  'glm-5-3-flash-260828': { in: 0.8, out: 2.8, cacheRead: 0.23 }, // 火山方舟模型 ID
  'GLM-5.3-Flash':  { in: 0.8, out: 2.8, cacheRead: 0.23 }, // ZCode 同款
  'GLM-5.3-FlashX': { in: 2,   out: 7,   cacheRead: 0.57 },
  'GLM-5.3':        { in: 8,   out: 28,  cacheRead: 2 },
  'MiniMax-M3':     { in: 2.1, out: 8.4, cacheRead: 0.42 },  // 官方永久 5 折价
  'MiniMax-M3.1-Flash': { in: 1, out: 4, cacheRead: 0.1 },
  'MiniMax-M2.7':   { in: 2.1, out: 8.4,  cacheRead: null },
  'MiniMax-M2.7-highspeed': { in: 2.1, out: 8.4, cacheRead: null },
  'deepseek-v4-pro':    { in: 6.75, out: 20.25, cacheRead: 0.23 }, // 分时均值（空闲 4.5/13.5，高峰 9/27）
  'deepseek-v4-flash':  { in: 1.5,  out: 6,     cacheRead: 0.03 }, // 分时均值（空闲 1/4，高峰 2/8）
  // 阿里云百炼（Model Studio）2026-10 官方价（北京地域最小档；缓存命中价未收录，按输入价保守计）
  'qwen3.8-flash': { in: 0.8,  out: 2.7 },
  'qwen3.7-plus':  { in: 2,    out: 8 },   // 限时 8 折原价档
  'qwen3.7-max':   { in: 12,   out: 36 },
};

// 订阅制工具：成本是「等价按量成本」，非实际扣费
const SUBSCRIPTION_TOOLS = new Set(['zcode', 'workbuddy', 'claudeCode']);

// Codex 下 GPT 系列走 ChatGPT Plus 套餐（等价），其余（切 cc-switch 第三方）为真实按量
const OPENAI_SUB_MODEL = /^(gpt[-_ ]|codex-auto-review|chatgpt)/i;

// 模型名 → 服务商（API 按量计费归属），大小写不敏感；未识别返回 null
// 注意顺序：kimi 系（k2/kimi）与 glm 系优先于更宽泛的前缀规则
function vendorOf(model) {
  const m = String(model || '').trim().toLowerCase();
  if (!m) return null;
  if (m.includes('glm')) return 'zhipu';
  if (m.includes('minimax')) return 'minimax';
  if (m.includes('deepseek')) return 'deepseek';
  if (m.includes('kimi') || m.includes('moonshot') || /^k2/.test(m)) return 'moonshot';
  // 火山方舟原生模型（豆包系）：方舟托管的三方模型（glm/deepseek/kimi…）走 providerId 归属，见 vendorForRow
  if (m.includes('doubao') || m.includes('seedance') || m.includes('seedream') || m.includes('hunyuan')) return 'volcengine';
  if (m.includes('qwen') || m.startsWith('qwq') || m.includes('tongyi') || m.includes('model-studio')) return 'bailian';
  if (m.includes('claude') || m.startsWith('anthropic')) return 'anthropic';
  if (/^(gpt|o1|o3|o4|chatgpt|codex)/.test(m) || m.includes('gpt-')) return 'openai';
  return null;
}

// 请求行 → 计费服务商（按量口径）。provider_id 比模型名更准确——
// 百炼 Model Studio 会托管三方模型（GLM/Kimi 经百炼计费），同模型名也可能分属订阅与按量账号；
// 订阅制 provider（account:* / coding-plan / start-plan / zcode-plan）返回 null：
// 等价成本不进按量桶，由工具卡片/套餐区块体现。无 provider 的行回退模型名规则。
function vendorForRow(row) {
  const pid = String(row.providerId || '').toLowerCase();
  if (pid) {
    if (/^account:|coding-plan|start-plan|zcode-plan/.test(pid)) return null;
    if (pid.includes('bigmodel') || pid.includes('zhipu')) return 'zhipu';
    if (pid.includes('model-studio') || pid.includes('bailian') || pid.includes('dashscope')) return 'bailian';
    if (pid.includes('deepseek')) return 'deepseek';
    if (pid.includes('minimax')) return 'minimax';
    if (pid.includes('moonshot') || pid.includes('kimi')) return 'moonshot';
    // 火山方舟线路：方舟托管的三方模型（glm/deepseek/kimi/qwen）计费归火山，ark 命名须排除 spark
    if ((pid.includes('ark') && !pid.includes('spark')) || pid.includes('volc') || pid.includes('doubao')) return 'volcengine';
  }
  return vendorOf(row.model);
}

function classifyRow(row) {
  if (row.tool === 'codex') row.subscription = OPENAI_SUB_MODEL.test(row.model || '');
  return row;
}

function makePricer(plans) {
  const overrides = (plans && plans.priceOverrides) || {};
  const table = Object.assign({}, DEFAULT_PRICING);
  for (const [k, v] of Object.entries(overrides)) table[k] = Object.assign({}, table[k], v);

  const fx = (plans && plans.usdCnyRate) || 7.2;

  // costUsd 已知的（cc-switch）直接采信；否则按单价表算等价成本
  function price(row) {
    if (row.costUsd != null) return { usd: row.costUsd, cny: row.costUsd * fx, equivalent: false };
    const p = table[row.model];
    if (!p) return { usd: null, cny: null, equivalent: true, noPrice: true };
    const cached = Math.min(row.cacheReadTokens || 0, row.inputTokens || 0);
    const plainIn = (row.inputTokens || 0) - cached;
    const inCost = plainIn / 1e6 * p.in + (p.cacheRead != null ? cached / 1e6 * p.cacheRead : cached / 1e6 * p.in);
    const ccCost = (row.cacheCreationTokens || 0) / 1e6 * (p.cacheWrite ?? p.in); // 缓存写入：无覆盖价时按输入价
    const outCost = (row.outputTokens || 0) / 1e6 * p.out;
    const cny = inCost + ccCost + outCost;
    return { usd: null, cny, equivalent: true };
  }

  return { price, classifyRow, fx, table, isSubscription: t => SUBSCRIPTION_TOOLS.has(t) };
}

module.exports = { makePricer, DEFAULT_PRICING, SUBSCRIPTION_TOOLS, OPENAI_SUB_MODEL, vendorOf, vendorForRow };
