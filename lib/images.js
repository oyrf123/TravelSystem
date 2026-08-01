/**
 * 精选图片映射 + 兜底策略
 *
 * 维护一份经过挑选的稳定 Unsplash 图片表，按关键词（中英文）归一化匹配目的地。
 * 未命中的目的地返回 null，由前端渲染「渐变 + 首字」的优雅占位，保证永不破图。
 */

// 每个条目：{ keywords: [中英文关键词...], url: 稳定的 Unsplash 图片直链 }
// 均附带 auto=format&fit=crop&w=1200&q=80 参数，保持加载体积可控。
const IMAGE_RULES = [
  { keywords: ['paris', 'eiffel', '巴黎', '埃菲尔'], url: 'photo-1502602898657-3e91760cbb34' },
  { keywords: ['tokyo', '东京'], url: 'photo-1540959733332-eab4deabeeaf' },
  { keywords: ['kyoto', '京都'], url: 'photo-1493976040374-85c8e12f0c0e' },
  { keywords: ['bali', '巴厘'], url: 'photo-1537996194471-e657df975ab4' },
  { keywords: ['santorini', '圣托里尼'], url: 'photo-1570077188670-e3a8d69ac5ff' },
  { keywords: ['iceland', '冰岛'], url: 'photo-1504893524553-b855bce32c67' },
  { keywords: ['maldives', '马尔代夫'], url: 'photo-1514282401047-d79a71a590e8' },
  { keywords: ['amalfi', 'italy', '意大利'], url: 'photo-1534447677768-be436bb09401' },
  { keywords: ['thailand', 'phuket', '泰国', '普吉'], url: 'photo-1552465011-b4e21bf6e79a' },
  { keywords: ['london', '伦敦'], url: 'photo-1513635269975-59663e0ac1ad' },
  { keywords: ['new york', '纽约'], url: 'photo-1496442226666-8d4d0e62e6e9' },
  { keywords: ['banff', 'canada', '加拿大', '班夫'], url: 'photo-1441974231531-c6227db76b6e' },
  { keywords: ['switzerland', 'swiss', '瑞士', '阿尔卑斯'], url: 'photo-1506905925346-21bda4d32df4' },
  { keywords: ['norway', '挪威'], url: 'photo-1601439678777-b2b3c56fa627' },
  { keywords: ['new zealand', 'queenstown', '新西兰'], url: 'photo-1469796466635-455ede028aca' },
  { keywords: ['sydney', 'australia', '澳大利亚', '悉尼'], url: 'photo-1506973035872-a4ec16b8e8d9' },
  { keywords: ['barcelona', 'spain', '西班牙', '巴塞罗那'], url: 'photo-1583422409516-2895a77efded' },
  { keywords: ['prague', '布拉格'], url: 'photo-1541849546-216549ae216d' },
  { keywords: ['egypt', 'cairo', 'pyramid', '埃及', '金字塔'], url: 'photo-1503177119275-0aa32b3a9368' },
  { keywords: ['morocco', '摩洛哥'], url: 'photo-1539020140153-e479b8c22e70' },
  { keywords: ['machu picchu', 'peru', '秘鲁', '马丘比丘'], url: 'photo-1526392060635-9d6019884377' },
  { keywords: ['sanya', 'hainan', '三亚', '海南', '海岛'], url: 'photo-1507525428034-b723cf961d3e' },
  { keywords: ['shanghai', '上海'], url: 'photo-1538428494232-7eca1d9b9e3c' },
  { keywords: ['beijing', 'great wall', '北京', '长城'], url: 'photo-1508804185872-d7badad00f7d' },
];

const BASE_URL = 'https://images.unsplash.com/';
const QUERY = '?auto=format&fit=crop&w=1200&q=80';

/**
 * 根据查询词（目的地名 / 国家 / 图片关键词）匹配一张图片 URL。
 * @param {string} query 任意文本，中英文均可
 * @returns {string|null} 图片 URL 或 null（未命中，交给前端渐变兜底）
 */
function findImage(query) {
  if (!query || typeof query !== 'string') return null;
  const q = query.toLowerCase().trim();
  if (!q) return null;

  for (const rule of IMAGE_RULES) {
    if (rule.keywords.some((k) => q.includes(k))) {
      return `${BASE_URL}${rule.url}${QUERY}`;
    }
  }
  return null;
}

module.exports = { findImage };
