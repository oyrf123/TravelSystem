/**
 * Claude API 集成：结构化输出生成个性化旅行推荐
 *
 * 模型：claude-opus-5，配合 output_config 的 json_schema 结构化输出，
 * 保证返回结果与演示模式结构一致。任何失败都向上抛出，由 server 兜底到演示模式。
 */

const Anthropic = require('@anthropic-ai/sdk');
const { findImage } = require('./images');
const { ensureFullProvince, deriveCountry } = require('./china-regions');

const MODEL = 'claude-opus-5';

// 结构化输出 Schema：顶层 recommendations 数组，3 个目的地，所有对象 additionalProperties: false
const REC_SCHEMA = {
  type: 'object',
  properties: {
    recommendations: {
      type: 'array',
      description: '3 个目的地推荐',
      items: {
        type: 'object',
        properties: {
          destination: { type: 'string', description: '「地区 · 城市」形式，例如 日本 · 京都' },
          country: { type: 'string', description: '国家或地区' },
          score: { type: 'integer', description: '0-100 的匹配度' },
          summary: { type: 'string', description: '一句话推荐理由' },
          reasons: { type: 'array', items: { type: 'string' }, description: '3-5 条基于用户偏好的匹配理由' },
          highlights: { type: 'array', items: { type: 'string' }, description: '4-6 个必玩亮点' },
          bestTime: { type: 'string', description: '最佳旅行时间' },
          days: { type: 'integer', description: '建议游玩天数' },
          budget: {
            type: 'object',
            properties: {
              total: { type: 'string', description: '预算估算，形如 约 ¥8,000 / 人' },
              level: { type: 'string', enum: ['经济型', '舒适型', '高端型'], description: '预算档位' },
            },
            required: ['total', 'level'],
            additionalProperties: false,
          },
          tips: { type: 'array', items: { type: 'string' }, description: '3-5 条实用旅行建议' },
          tags: { type: 'array', items: { type: 'string' }, description: '目的地标签' },
          itinerary: {
            type: 'array',
            description: '逐日行程，天数严格等于用户的出行天数，每天分早/午/晚三个时段',
            items: {
              type: 'object',
              properties: {
                day: { type: 'integer', description: '第几天，从 1 开始' },
                title: { type: 'string', description: '当天主题，如 抵达 · 老城漫步' },
                slots: {
                  type: 'object',
                  properties: {
                    morning: { type: 'string', description: '早上安排' },
                    afternoon: { type: 'string', description: '中午/下午安排' },
                    evening: { type: 'string', description: '晚上安排' },
                  },
                  required: ['morning', 'afternoon', 'evening'],
                  additionalProperties: false,
                },
              },
              required: ['day', 'title', 'slots'],
              additionalProperties: false,
            },
          },
        },
        required: [
          'destination', 'country', 'score', 'summary',
          'reasons', 'highlights', 'bestTime', 'days',
          'budget', 'tips', 'tags', 'itinerary',
        ],
        additionalProperties: false,
      },
    },
  },
  required: ['recommendations'],
  additionalProperties: false,
};

function buildSystemPrompt() {
  return [
    '你是资深旅行规划师，擅长根据旅行者的偏好精准推荐目的地。',
    '你的任务：根据用户提供的偏好信息，严格按给定的 JSON Schema 输出 3 个最匹配的旅行目的地推荐。',
    '',
    '要求：',
    '- 所有文本使用简体中文；',
    '- destination 必须为「地区 · 城市」两级（例如「日本 · 京都」），**必须同时写出地区与具体城市名**，禁止只写地区或只写国家；',
    '- 中国大陆目的地必须写明完整省份 + 具体城市（例如「海南 · 三亚」「四川 · 九寨沟」），直辖市保留「上海」形式，country 统一为「中国」；',
    '- score 为 0-100 的整数，代表与用户需求的匹配度；',
    '- summary 用一句话概括为什么推荐这里；',
    '- reasons 给出 3-5 条紧扣用户偏好的具体理由，不要空泛；',
    '- highlights 给出 4-6 个必玩亮点；',
    '- budget.total 形如「约 ¥8,000 / 人」；',
    '- itinerary 为逐日行程，**天数必须严格等于用户的出行天数**（用户选 5 天就输出 5 项，day 从 1 到 N）；',
    '- 每天的 slots 必须包含 morning（早上）、afternoon（中午/下午）、evening（晚上）三条具体安排，不要空；',
    '- 行程要贴合该 destination 的真实景点与节奏：第一天通常含抵达，最后一天含返程；天少则紧凑合并，天多则安排周边游/自由活动；',
    '- 输出必须严格符合 JSON Schema，只返回 JSON，不要输出任何多余文字。',
  ].join('\n');
}

function buildUserMessage(prefs) {
  const dateLabel = prefs.date
    ? `${Number(prefs.date.slice(5, 7))} 月 ${Number(prefs.date.slice(8, 10))} 日`
    : `${prefs.month} 月`;
  return [
    '用户旅行偏好：',
    `- 出行日期：${dateLabel}（具体到天）`,
    `- 计划天数：${prefs.days} 天`,
    `- 预算水平：${prefs.budget}（经济型 / 舒适型 / 高端型）`,
    `- 旅行风格：${prefs.styles.length ? prefs.styles.join('、') : '无特别偏好'}`,
    `- 目的地区域偏好：${prefs.region}`,
    `- 同行人数：${prefs.party} 人`,
    `- 补充要求：${prefs.notes || '无'}`,
    '',
    `请推荐 3 个最适合的目的地，并给出详细理由。每个目的地的 itinerary 严格按 ${prefs.days} 天逐日安排（day 从 1 到 ${prefs.days}）。`,
  ].join('\n');
}

function asString(v, fallback = '') {
  return typeof v === 'string' ? v : fallback;
}

function asArray(v) {
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
}

/**
 * 归一化逐日行程：按 day 排序、严格取前 N 天、时段缺失补空。
 * 任何异常都返回空数组，绝不拖垮整个推荐。
 * @param {unknown} raw 模型返回的 itinerary
 * @param {number} days 用户出行天数
 * @returns {Array<{day:number,title:string,slots:{morning:string,afternoon:string,evening:string}}>}
 */
function normalizeItinerary(raw, days) {
  if (!Array.isArray(raw) || !Number.isInteger(days) || days < 1) return [];
  const list = raw
    .map((item, i) => {
      if (!item || typeof item !== 'object') return null;
      const day = Number.isInteger(item.day) && item.day >= 1 ? item.day : i + 1;
      const slots = item.slots && typeof item.slots === 'object' ? item.slots : {};
      return {
        day,
        title: asString(item.title, `第 ${day} 天`),
        slots: {
          morning: asString(slots.morning),
          afternoon: asString(slots.afternoon),
          evening: asString(slots.evening),
        },
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.day - b.day)
    .slice(0, days);
  // 补齐缺失的天数（模型漏天时以空时段填充，保证 N 天完整）
  for (let d = 1; d <= days; d++) {
    if (!list.some((x) => x.day === d)) {
      list.push({ day: d, title: `第 ${d} 天`, slots: { morning: '', afternoon: '', evening: '' } });
    }
  }
  return list.sort((a, b) => a.day - b.day).slice(0, days);
}

/** 防御性归一化：把模型返回整理成与演示模式一致的结构，异常直接抛出让外层兜底 */
function normalize(parsed, prefs) {
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.recommendations)) {
    throw new Error('AI 返回格式不符合预期');
  }

  // 用户出行天数：行程严格按此逐日编排
  const days = Math.min(30, Math.max(1, Number(prefs && prefs.days) || 5));

  const recommendations = parsed.recommendations.slice(0, 3).map((r) => {
    let destination = asString(r.destination, '未知目的地');
    // country 可能为空，先从目的地名推导，再做省份补全
    const country = deriveCountry(destination, r.country);
    // 强制中国大陆目的地显示完整省份名（如「中国 · 三亚」→「海南 · 三亚」）
    destination = ensureFullProvince(destination, country);
    return {
      destination,
      country,
      score: Math.max(0, Math.min(100, Number(r.score) || 50)),
      summary: asString(r.summary),
      reasons: asArray(r.reasons).slice(0, 4),
      highlights: asArray(r.highlights).slice(0, 6),
      bestTime: asString(r.bestTime),
      days: Number(r.days) || 5,
      budget: {
        total: asString(r.budget && r.budget.total),
        level: asString(r.budget && r.budget.level, '舒适型'),
      },
      tips: asArray(r.tips).slice(0, 5),
      tags: asArray(r.tags).slice(0, 6),
      itinerary: normalizeItinerary(r.itinerary, days),
      image: findImage(`${destination} ${country}`),
    };
  });

  return { source: 'ai', recommendations };
}

/**
 * 调用 Claude 生成个性化推荐。
 * @param {object} prefs 偏好对象
 * @returns {Promise<object>} 归一化后的推荐结果
 * @throws {Error} 任何失败都会抛出，由调用方兜底到演示模式
 */
async function recommendViaAI(prefs) {
  if (!process.env.ANTHROPIC_API_KEY) {
    const err = new Error('ANTHROPIC_API_KEY 未配置');
    err.code = 'NO_KEY';
    throw err;
  }

  const client = new Anthropic();
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 8000,
    system: buildSystemPrompt(),
    messages: [{ role: 'user', content: buildUserMessage(prefs) }],
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: REC_SCHEMA },
    },
  });

  // Claude Opus 5 可能因安全分类器拒绝请求，先检查 stop_reason 再读内容
  if (response.stop_reason === 'refusal') {
    const err = new Error('Claude 拒绝了本次请求');
    err.code = 'REFUSAL';
    throw err;
  }

  const text = response.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n');
  if (!text) {
    const err = new Error('响应中缺少文本内容');
    err.code = 'EMPTY';
    throw err;
  }

  return normalize(JSON.parse(text), prefs);
}

module.exports = { recommendViaAI, MODEL };
