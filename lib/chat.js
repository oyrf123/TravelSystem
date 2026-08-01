/**
 * 实时 AI 对话逻辑
 *
 * - streamChatReply：调用 Claude API streaming，逐块回调文本增量（打字机效果）
 * - demoReply：无 API Key 时基于目的地库的轻量演示机器人
 */

const Anthropic = require('@anthropic-ai/sdk');
const { DESTINATIONS } = require('./demo');

const MODEL = 'claude-opus-5';

/** 旅行助手 system prompt：专注旅行，中文，简洁友好 */
function buildChatSystemPrompt() {
  return [
    '你是「旅途」的 AI 旅行助手，一位资深且亲切的旅行规划师。',
    '你的职责：围绕旅行给出实用、具体的建议——目的地推荐、季节天气、行程规划、预算、交通、住宿、美食、安全事项等。',
    '',
    '回答要求：',
    '- 全部使用简体中文；',
    '- 简洁、友好、有干货，避免空话；适合短对话，回复通常 3-6 句话；',
    '- 当用户没给背景时，主动询问关键信息（目的地、时间、预算、同行人）；',
    '- 如果问题明显与旅行无关，礼貌说明你专注旅行问题，并引导回旅行话题；',
    '- 涉及安全/健康话题时给出谨慎建议（如高海拔、饮食卫生）。',
  ].join('\n');
}

/**
 * 调用 Claude streaming 生成回复。
 * @param {Array<{role:string,content:string}>} messages 完整对话历史（含本轮 user 消息）
 * @param {(text:string)=>void} onDelta 每个文本增量回调
 * @returns {Promise<string>} 完整回复文本
 * @throws {Error} 任何失败都会抛出
 */
async function streamChatReply(messages, onDelta) {
  if (!process.env.ANTHROPIC_API_KEY) {
    const err = new Error('ANTHROPIC_API_KEY 未配置');
    err.code = 'NO_KEY';
    throw err;
  }

  const client = new Anthropic();
  let full = '';

  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: 4096,
    system: buildChatSystemPrompt(),
    messages,
    output_config: { effort: 'medium' },
  });

  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      full += event.delta.text;
      onDelta(event.delta.text);
    }
  }

  // 校验 refusal：Claude Opus 5 可能被安全分类器拒绝
  const final = await stream.finalMessage();
  if (final && final.stop_reason === 'refusal') {
    const err = new Error('Claude 拒绝了本次请求');
    err.code = 'REFUSAL';
    throw err;
  }

  return full;
}

/** 演示机器人关键词 → 对应目的地（取前 2 个） */
function matchByKeywords(message) {
  const m = message.toLowerCase();
  const kwMap = {
    海岛: '海岛度假', 海滩: '海岛度假', 海边: '海岛度假', 潜水: '海岛度假',
    雪山: '自然风光', 徒步: '户外探险', 登山: '户外探险', 探险: '户外探险',
    美食: '美食', 吃: '美食',
    历史: '历史文化', 古迹: '历史文化', 博物馆: '历史文化', 古镇: '历史文化',
    亲子: '亲子', 孩子: '亲子', 老人: '亲子',
    浪漫: '情侣浪漫', 蜜月: '情侣浪漫', 情侣: '情侣浪漫',
    都市: '城市漫步', 城市: '城市漫步', 逛街: '城市漫步',
  };

  for (const [kw, style] of Object.entries(kwMap)) {
    if (m.includes(kw)) {
      return DESTINATIONS
        .filter((d) => d.styles.includes(style))
        .slice(0, 2);
    }
  }
  return null;
}

/**
 * 演示机器人：根据消息返回一段回复话术。
 * @param {string} message 用户消息
 * @param {Array} history 对话历史（未使用，保留签名一致性）
 * @returns {string} 回复文本
 */
function demoReply(message) {
  const matches = matchByKeywords(message);
  if (matches && matches.length) {
    const names = matches.map((d) => `「${d.name}」`).join('、');
    return `为你推荐：${names}。\n\n${matches
      .map((d) => `• ${d.name}：${d.summary}（最佳 ${d.bestTime}）`)
      .join('\n')}\n\n（当前为演示模式。配置 ANTHROPIC_API_KEY 后可获得更智能、可追问的 AI 旅行助手。）`;
  }
  return '我是「旅途」的 AI 旅行助手，可以为你推荐目的地、规划行程、提醒季节穿搭与出行安全。\n\n告诉我：你想去哪里？大概什么时间、多少天、什么预算？或者说说你的偏好（海岛、雪山、美食、亲子……），我来给你建议。\n\n（当前为演示模式，配置 ANTHROPIC_API_KEY 后可获得更智能的实时对话。）';
}

module.exports = { streamChatReply, demoReply, buildChatSystemPrompt };
