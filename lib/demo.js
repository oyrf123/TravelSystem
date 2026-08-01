/**
 * 演示模式：精选目的地库 + 规则打分引擎
 *
 * 未配置 Claude API Key 或调用失败时使用。
 * 通过「风格 / 区域 / 月份 / 预算 / 天数」五维加权打分，输出与 AI 模式完全一致的结构。
 */

const { findImage } = require('./images');
const { ensureFullProvince } = require('./china-regions');

const REGIONS = ['国内', '亚洲', '欧洲', '美洲', '大洋洲', '非洲'];
const BUDGET_ORDER = ['经济型', '舒适型', '高端型'];
const BUDGET_FACTOR = { 经济型: 0.7, 舒适型: 1.0, 高端型: 1.6 };
const PARTY_FACTOR = { 1: 1.0, 2: 0.9, 3: 0.8, 4: 0.75 }; // 键为档位序号

// 目的地库：dailyCost 为舒适型基准下的人均每日参考成本（¥）
const DESTINATIONS = [
  {
    name: '云南 · 大理/丽江', country: '中国', region: '国内',
    styles: ['自然风光', '历史文化', '美食', '情侣浪漫'],
    budgetLevel: '经济型', bestMonths: [3, 4, 5, 9, 10, 11], minDays: 4, dailyCost: 500,
    bestTime: '3-5月、9-11月',
    summary: '苍山洱海间的慢生活，风花雪月的诗与远方。',
    highlights: ['洱海环湖骑行', '丽江古城夜逛', '玉龙雪山', '喜洲古镇', '苍山索道', '白族扎染体验'],
    tags: ['慢生活', '古镇', '湖光山色', '文艺'],
    tips: ['大理建议避开节假日高峰', '环洱海骑行分两段更轻松', '丽江古城适合住一晚感受夜景'],
  },
  {
    name: '四川 · 九寨沟', country: '中国', region: '国内',
    styles: ['自然风光', '户外探险', '亲子'],
    budgetLevel: '舒适型', bestMonths: [9, 10, 11, 4, 5], minDays: 4, dailyCost: 700,
    bestTime: '9-11月（秋色）、4-5月',
    summary: '人间瑶池，五彩斑斓的海子与瀑布群。',
    highlights: ['五花海', '诺日朗瀑布', '长海', '珍珠滩瀑布', '黄龙景区', '藏羌风情寨'],
    tags: ['世界自然遗产', '湖泊', '摄影', '秋色'],
    tips: ['景区实行分时段预约，务必提前购票', '海拔较高，注意防晒与防寒', '一天游览略赶，建议住沟口次日再进'],
  },
  {
    name: '海南 · 三亚', country: '中国', region: '国内',
    styles: ['海岛度假', '亲子', '美食'],
    budgetLevel: '舒适型', bestMonths: [10, 11, 12, 1, 2, 3], minDays: 4, dailyCost: 900,
    bestTime: '10月-次年3月',
    summary: '椰林碧海，冬季里的一抹温暖阳光。',
    highlights: ['亚龙湾沙滩', '蜈支洲岛', '南山文化旅游区', '椰梦长廊', '第一市场海鲜', '亚龙湾热带天堂'],
    tags: ['海岛', '暖冬', '亲子', '潜水'],
    tips: ['海鲜在市区市场加工比景区便宜很多', '蜈支洲岛记得提前订船票', '冬季早晚温差大，备一件薄外套'],
  },
  {
    name: '甘肃 · 敦煌', country: '中国', region: '国内',
    styles: ['历史文化', '户外探险'],
    budgetLevel: '经济型', bestMonths: [5, 6, 9, 10], minDays: 3, dailyCost: 600,
    bestTime: '5-6月、9-10月',
    summary: '大漠孤烟，千年莫高的丝路史诗。',
    highlights: ['莫高窟', '鸣沙山月牙泉', '玉门关', '雅丹魔鬼城', '阳关', '沙漠露营'],
    tags: ['丝路', '世界遗产', '沙漠', '壁画'],
    tips: ['莫高窟门票限量，需提前 30 天在官网预约', '鸣沙山傍晚去可避开暴晒', '沙漠昼夜温差大，备足衣物'],
  },
  {
    name: '上海', country: '中国', region: '国内',
    styles: ['城市漫步', '美食', '亲子'],
    budgetLevel: '舒适型', bestMonths: [4, 5, 9, 10, 11], minDays: 3, dailyCost: 1000,
    bestTime: '4-5月、9-11月',
    summary: '梧桐树下的海派风情，新与旧的摩登碰撞。',
    highlights: ['外滩夜景', '武康路历史建筑', '豫园', '上海博物馆', '迪士尼乐园', '田子坊'],
    tags: ['都市', '海派文化', '美食', '建筑'],
    tips: ['外滩夜景最佳机位在对岸陆家嘴滨江', '博物馆多数免费，需预约', '地铁四通八达，出行首选'],
  },
  {
    name: '北京', country: '中国', region: '国内',
    styles: ['历史文化', '城市漫步', '亲子'],
    budgetLevel: '舒适型', bestMonths: [4, 5, 9, 10], minDays: 3, dailyCost: 900,
    bestTime: '4-5月、9-10月',
    summary: '六朝古都，红墙绿瓦里的皇城气象。',
    highlights: ['故宫博物院', '八达岭长城', '颐和园', '天坛', '什刹海胡同', '国家博物馆'],
    tags: ['古都', '皇家园林', '胡同', '文化'],
    tips: ['故宫需提前 7 天预约门票', '长城建议避开节假日人潮', '胡同深处藏着最地道的早餐'],
  },
  {
    name: '广西 · 桂林阳朔', country: '中国', region: '国内',
    styles: ['自然风光', '户外探险'],
    budgetLevel: '经济型', bestMonths: [4, 5, 9, 10, 11], minDays: 3, dailyCost: 500,
    bestTime: '4-5月、9-11月',
    summary: '山水甲天下，漓江竹筏画中游。',
    highlights: ['漓江游船', '遇龙河竹筏', '阳朔西街', '十里画廊骑行', '银子岩', '老寨山日落'],
    tags: ['山水', '骑行', '喀斯特', '摄影'],
    tips: ['遇龙河竹筏比漓江更安静惬意', '骑行十里画廊是经典玩法', '避开雨季（6-8月）水面更清'],
  },
  {
    name: '内蒙古 · 呼伦贝尔', country: '中国', region: '国内',
    styles: ['自然风光', '户外探险', '亲子'],
    budgetLevel: '经济型', bestMonths: [6, 7, 8], minDays: 4, dailyCost: 600,
    bestTime: '6-8月（草原季）',
    summary: '风吹草低见牛羊，天地辽阔的自由。',
    highlights: ['呼伦贝尔大草原', '额尔古纳湿地', '满洲里国门', '白桦林', '蒙古包住宿', '边境公路'],
    tags: ['草原', '辽阔', '星空', '亲子'],
    tips: ['包车或自驾是最佳方式', '草原蚊虫多，备好驱蚊用品', '7月那达慕大会值得一看'],
  },
  {
    name: '西藏 · 拉萨', country: '中国', region: '国内',
    styles: ['历史文化', '自然风光', '户外探险'],
    budgetLevel: '舒适型', bestMonths: [5, 6, 7, 8, 9], minDays: 6, dailyCost: 800,
    bestTime: '5-10月',
    summary: '日光之城，离天最近的信仰与圣境。',
    highlights: ['布达拉宫', '大昭寺', '八廓街', '纳木错', '羊卓雍措', '色拉寺辩经'],
    tags: ['高原', '信仰', '雪山', '湖泊'],
    tips: ['提前适应高原，首日避免剧烈运动', '布达拉宫与大昭寺需提前预约', '红景天等高原药可提前服用'],
  },
  {
    name: '山东 · 青岛', country: '中国', region: '国内',
    styles: ['海岛度假', '城市漫步', '美食'],
    budgetLevel: '经济型', bestMonths: [6, 7, 8, 9], minDays: 3, dailyCost: 600,
    bestTime: '6-9月',
    summary: '红瓦绿树碧海蓝天，啤酒与海的夏天。',
    highlights: ['栈桥', '八大关万国建筑', '崂山', '金沙滩', '青岛啤酒博物馆', '小鱼山日落'],
    tags: ['海滨', '德式建筑', '啤酒', '避暑'],
    tips: ['啤酒博物馆配原浆超值', '8月啤酒节最热闹', '八大关的梧桐大道适合慢走'],
  },
  {
    name: '日本 · 京都', country: '日本', region: '亚洲',
    styles: ['历史文化', '美食', '城市漫步', '情侣浪漫'],
    budgetLevel: '舒适型', bestMonths: [3, 4, 5, 10, 11], minDays: 4, dailyCost: 1200,
    bestTime: '3-5月（樱花）、10-11月（红叶）',
    summary: '千年古都，一砖一瓦都是唐风宋韵。',
    highlights: ['清水寺', '伏见稻荷大社', '祇园', '岚山竹林', '金阁寺', '和服漫步'],
    tags: ['古都', '神社', '抹茶', '和服'],
    tips: ['樱花与红叶季需提前半年订房', '岚山小火车建议清晨去排队', '体验一次穿和服逛清水寺'],
  },
  {
    name: '泰国 · 曼谷/清迈', country: '泰国', region: '亚洲',
    styles: ['美食', '历史文化', '海岛度假'],
    budgetLevel: '经济型', bestMonths: [11, 12, 1, 2, 3], minDays: 5, dailyCost: 700,
    bestTime: '11月-次年3月',
    summary: '微笑之国，庙宇、夜市与热带风情。',
    highlights: ['大皇宫', '湄南河水上市场', '清迈古城', '契迪龙寺', '周末夜市', '泰式按摩'],
    tags: ['寺庙', '夜市', '性价比', '美食'],
    tips: ['夜市美食多到一天吃不完', '进寺庙需穿着得体（过膝）', '落地签政策以官方最新为准'],
  },
  {
    name: '印度尼西亚 · 巴厘岛', country: '印度尼西亚', region: '亚洲',
    styles: ['海岛度假', '自然风光', '美食'],
    budgetLevel: '舒适型', bestMonths: [4, 5, 6, 9, 10], minDays: 5, dailyCost: 900,
    bestTime: '4-10月（旱季）',
    summary: '众神之岛，梯田、海浪与无边泳池。',
    highlights: ['情人崖', '乌布梯田', '海神庙', '金巴兰海滩', '佩尼达岛浮潜', '巴厘岛 SPA'],
    tags: ['海岛', '梯田', '度假村', '冲浪'],
    tips: ['乌布比库塔更安静文艺', '佩尼达岛需包车或一日游', '骑摩托是本地玩法但注意安全'],
  },
  {
    name: '马尔代夫', country: '马尔代夫', region: '亚洲',
    styles: ['海岛度假', '情侣浪漫', '亲子'],
    budgetLevel: '高端型', bestMonths: [11, 12, 1, 2, 3, 4], minDays: 5, dailyCost: 2500,
    bestTime: '11月-次年4月（旱季）',
    summary: '印度洋上的珍珠，一岛一世界的纯粹。',
    highlights: ['水上屋', '珊瑚礁浮潜', '落日巡航', '海底餐厅', '海豚巡游', '蜜月布置'],
    tags: ['蜜月', '奢华', '潜水', '度假岛'],
    tips: ['选岛看浮潜等级与房型', '雨季集中在 5-11 月', '机上过夜行程建议留一晚中转'],
  },
  {
    name: '新加坡', country: '新加坡', region: '亚洲',
    styles: ['城市漫步', '美食', '亲子'],
    budgetLevel: '舒适型', bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], minDays: 4, dailyCost: 1100,
    bestTime: '全年皆宜',
    summary: '花园城市，秩序与绿意中的南洋都会。',
    highlights: ['滨海湾花园', '圣淘沙岛', '环球影城', '牛车水', '鱼尾狮公园', '夜间动物园'],
    tags: ['都市', '亲子', '美食', '干净'],
    tips: ['环球影城建议买快速通行证', '珍宝海鲜的黑胡椒蟹必尝', '地铁加步行即可逛遍核心区'],
  },
  {
    name: '韩国 · 首尔', country: '韩国', region: '亚洲',
    styles: ['城市漫步', '美食', '购物'],
    budgetLevel: '经济型', bestMonths: [4, 5, 6, 9, 10, 11], minDays: 4, dailyCost: 800,
    bestTime: '4-6月、9-11月',
    summary: '潮流与古韵交织的韩流之都。',
    highlights: ['景福宫', '明洞', '弘大', '北村韩屋村', '南山首尔塔', '汉江公园'],
    tags: ['韩流', '购物', '咖啡', '美食'],
    tips: ['免税店购物记得先领优惠券', '景福宫穿韩服可免费入场', '弘大是年轻人的文艺聚集地'],
  },
  {
    name: '法国 · 巴黎', country: '法国', region: '欧洲',
    styles: ['历史文化', '美食', '城市漫步', '情侣浪漫'],
    budgetLevel: '舒适型', bestMonths: [4, 5, 6, 9, 10], minDays: 5, dailyCost: 1500,
    bestTime: '4-6月、9-10月',
    summary: '光之城，浪漫与艺术的终极想象。',
    highlights: ['埃菲尔铁塔', '卢浮宫', '塞纳河游船', '香榭丽舍大街', '奥赛博物馆', '法式晚餐'],
    tags: ['浪漫', '艺术', '咖啡', '建筑'],
    tips: ['卢浮宫周五晚间人少', '博物馆通票（Paris Pass）更划算', '蒙马特高地看全城日落'],
  },
  {
    name: '意大利', country: '意大利', region: '欧洲',
    styles: ['历史文化', '美食', '城市漫步', '情侣浪漫'],
    budgetLevel: '舒适型', bestMonths: [4, 5, 6, 9, 10], minDays: 6, dailyCost: 1400,
    bestTime: '4-6月、9-10月',
    summary: '文艺复兴的故乡，美食与艺术的饕餮。',
    highlights: ['罗马斗兽场', '威尼斯水城', '佛罗伦萨大教堂', '五渔村', '米兰大教堂', '意面与咖啡'],
    tags: ['文艺复兴', '美食', '古城', '艺术'],
    tips: ['罗马斗兽场建议提前订票避开排队', '威尼斯主岛住宿贵，可住梅斯特雷', '意铁早买票便宜很多'],
  },
  {
    name: '瑞士 · 阿尔卑斯', country: '瑞士', region: '欧洲',
    styles: ['自然风光', '户外探险'],
    budgetLevel: '高端型', bestMonths: [6, 7, 8, 9], minDays: 6, dailyCost: 2200,
    bestTime: '6-9月',
    summary: '湖光山色的极致，童话般的纯净。',
    highlights: ['少女峰', '因特拉肯', '卢塞恩湖', '马特洪峰', '冰川列车', '高山徒步'],
    tags: ['雪山', '湖泊', '徒步', '铁路'],
    tips: ['瑞士旅行通票（Swiss Travel Pass）很划算', '少女峰门票提前网上买更便宜', '小镇住宿比大城市更具风情'],
  },
  {
    name: '希腊 · 圣托里尼', country: '希腊', region: '欧洲',
    styles: ['海岛度假', '情侣浪漫', '历史文化'],
    budgetLevel: '舒适型', bestMonths: [5, 6, 7, 8, 9, 10], minDays: 5, dailyCost: 1300,
    bestTime: '5-10月',
    summary: '蓝顶白墙，爱琴海上的日落神话。',
    highlights: ['伊亚日落', '蓝顶教堂', '黑沙滩', '圣岛酒庄', '帆船出海', '悬崖酒店'],
    tags: ['爱琴海', '日落', '蜜月', '摄影'],
    tips: ['伊亚日落要提前两小时占位', '自驾环岛更能看到小众海滩', '悬崖酒店旺季一房难求'],
  },
  {
    name: '冰岛', country: '冰岛', region: '欧洲',
    styles: ['自然风光', '户外探险', '情侣浪漫'],
    budgetLevel: '高端型', bestMonths: [6, 7, 8, 9, 10], minDays: 6, dailyCost: 2100,
    bestTime: '6-9月（夏季极昼）、9-次年3月（极光）',
    summary: '冰与火之国，世界尽头的奇观。',
    highlights: ['蓝湖温泉', '黄金圈', '冰川徒步', '黑沙滩', '极光（冬季）', '斯科加瀑布'],
    tags: ['极光', '冰川', '瀑布', '奇观'],
    tips: ['租车环岛建议四驱车', '极光季（9-3月）务必提前查 KP 值', '物价较高，超市解决正餐更省钱'],
  },
  {
    name: '西班牙 · 巴塞罗那', country: '西班牙', region: '欧洲',
    styles: ['城市漫步', '历史文化', '美食'],
    budgetLevel: '舒适型', bestMonths: [4, 5, 6, 9, 10], minDays: 4, dailyCost: 1300,
    bestTime: '4-6月、9-10月',
    summary: '高迪的奇想之城，地中海边的艺术狂欢。',
    highlights: ['圣家堂', '巴特罗之家', '兰布拉大道', '古埃尔公园', '波盖利亚市场', '海鲜饭'],
    tags: ['高迪', '建筑', '海滩', '美食'],
    tips: ['圣家堂必须提前网上预约', '波盖利亚市场是美食天堂', '黄昏时去巴塞罗那海滩很惬意'],
  },
  {
    name: '美国 · 纽约', country: '美国', region: '美洲',
    styles: ['城市漫步', '历史文化', '美食', '购物'],
    budgetLevel: '高端型', bestMonths: [4, 5, 6, 9, 10], minDays: 5, dailyCost: 2000,
    bestTime: '4-6月、9-10月',
    summary: '不夜之城，世界之都的无限可能。',
    highlights: ['时代广场', '自由女神像', '中央公园', '大都会博物馆', '百老汇', '布鲁克林大桥'],
    tags: ['都市', '博物馆', '百老汇', '多元'],
    tips: ['大都会博物馆票价是「建议价」', '百老汇当天早鸟票便宜', '地铁卡可重复充值'],
  },
  {
    name: '加拿大 · 班夫', country: '加拿大', region: '美洲',
    styles: ['自然风光', '户外探险'],
    budgetLevel: '舒适型', bestMonths: [6, 7, 8, 9], minDays: 5, dailyCost: 1500,
    bestTime: '6-9月',
    summary: '落基山脉的翡翠湖泊，北美最美公路。',
    highlights: ['路易斯湖', '梦莲湖', '班夫小镇', '冰原大道', '硫磺山温泉', '野生动物'],
    tags: ['国家公园', '湖泊', '徒步', '自驾'],
    tips: ['梦莲湖日出观景台要赶早', '冰原大道自驾是最佳体验', '住班夫小镇或路易斯湖村'],
  },
  {
    name: '秘鲁 · 马丘比丘', country: '秘鲁', region: '美洲',
    styles: ['历史文化', '户外探险'],
    budgetLevel: '舒适型', bestMonths: [5, 6, 7, 8, 9, 10], minDays: 6, dailyCost: 1200,
    bestTime: '5-10月（旱季）',
    summary: '失落的印加天空之城，南美之巅。',
    highlights: ['马丘比丘', '圣谷', '库斯科古城', '彩虹山', '印加古道徒步', '可爱的羊驼'],
    tags: ['世界遗产', '印加', '高山', '徒步'],
    tips: ['马丘比丘门票限量，提前数月预订', '库斯科先适应高原再上山', '选清晨时段人少光线好'],
  },
  {
    name: '新西兰 · 南岛', country: '新西兰', region: '大洋洲',
    styles: ['自然风光', '户外探险'],
    budgetLevel: '舒适型', bestMonths: [10, 11, 12, 1, 2, 3], minDays: 6, dailyCost: 1500,
    bestTime: '10月-次年3月',
    summary: '中土世界的取景地，纯净的自然课堂。',
    highlights: ['皇后镇', '米尔福德峡湾', '库克山', '冰川', '霍比特村', '蒂卡波观星'],
    tags: ['纯净', '自驾', '星空', '极限运动'],
    tips: ['自驾是南岛主流玩法', '皇后镇是极限运动之都', '蒂卡波是全球最佳观星地之一'],
  },
  {
    name: '澳大利亚 · 悉尼', country: '澳大利亚', region: '大洋洲',
    styles: ['城市漫步', '海岛度假', '亲子'],
    budgetLevel: '舒适型', bestMonths: [10, 11, 12, 1, 2, 3], minDays: 5, dailyCost: 1500,
    bestTime: '10月-次年3月',
    summary: '南半球的阳光海岸，歌剧院旁的松弛。',
    highlights: ['悉尼歌剧院', '海港大桥', '邦迪海滩', '蓝山国家公园', '塔龙加动物园', '悉尼鱼市场'],
    tags: ['歌剧院', '海滩', '亲子', '阳光'],
    tips: ['歌剧院有中文导览团', '邦迪海滩到库吉是经典海岸步道', '鱼市场现选现吃最过瘾'],
  },
  {
    name: '埃及', country: '埃及', region: '非洲',
    styles: ['历史文化', '户外探险'],
    budgetLevel: '舒适型', bestMonths: [10, 11, 12, 1, 2, 3, 4], minDays: 6, dailyCost: 1100,
    bestTime: '10月-次年4月',
    summary: '尼罗河畔的千年文明，金字塔的不朽传奇。',
    highlights: ['吉萨金字塔', '尼罗河游轮', '卢克索神庙', '红海潜水', '阿布辛贝神庙', '埃及博物馆'],
    tags: ['古文明', '金字塔', '尼罗河', '沙漠'],
    tips: ['尼罗河游轮是串起沿线景点的好方式', '红海胡尔格达适合潜水', '夏日酷热，10-4月出行最佳'],
  },
  {
    name: '摩洛哥', country: '摩洛哥', region: '非洲',
    styles: ['历史文化', '美食', '城市漫步'],
    budgetLevel: '经济型', bestMonths: [3, 4, 5, 9, 10, 11], minDays: 6, dailyCost: 900,
    bestTime: '3-5月、9-11月',
    summary: '北非色彩之城，撒哈拉的门户。',
    highlights: ['撒哈拉沙漠露营', '马拉喀什市集', '舍夫沙万蓝城', '菲斯古城', '手工艺品', '薄荷茶'],
    tags: ['沙漠', '彩色之城', '市集', '异域'],
    tips: ['沙漠团选 2-3 日有充足时间', '舍夫沙万拍摄清晨光线最佳', '市集购物记得砍价'],
  },
];

/** 计算两个月份的环状距离（0-6） */
function monthDistance(a, b) {
  const d = Math.abs(a - b);
  return Math.min(d, 12 - d);
}

/** 对单个目的地打分，返回 { score, reasons } */
function scoreDestination(dest, prefs) {
  let score = 0;
  const reasons = [];

  // 风格匹配（最高 +30）
  const styleHits = dest.styles.filter((s) => prefs.styles.includes(s));
  if (styleHits.length > 0) {
    score += Math.min(30, styleHits.length * 10);
    reasons.push(`与你的「${styleHits.join('、')}」偏好高度契合`);
  } else if (prefs.styles.length === 0) {
    score += 10;
    reasons.push('风格多元，值得探索');
  }

  // 区域匹配（最高 +15）
  if (prefs.region === '不限') {
    score += 5;
    reasons.push('不受地域限制，为你精选');
  } else if (dest.region === prefs.region) {
    score += 15;
    reasons.push(`聚焦你偏好的「${prefs.region}」区域`);
  }

  // 月份匹配（最高 +20）
  if (dest.bestMonths.includes(prefs.month)) {
    score += 20;
    reasons.push(`${prefs.month} 月正值最佳旅行季节`);
  } else {
    const dist = Math.min(...dest.bestMonths.map((m) => monthDistance(m, prefs.month)));
    if (dist <= 1) {
      score += 12;
      reasons.push('季节相近，依然适合出行');
    } else if (dist <= 2) {
      score += 6;
      reasons.push('非旺季，游客更少价格更优');
    }
  }

  // 预算匹配（最高 +15）
  const userIdx = BUDGET_ORDER.indexOf(prefs.budget);
  const destIdx = BUDGET_ORDER.indexOf(dest.budgetLevel);
  const diff = Math.abs(userIdx - destIdx);
  if (diff === 0) {
    score += 15;
    reasons.push(`「${prefs.budget}」预算与当地消费水平匹配`);
  } else if (diff === 1) {
    score += 8;
    reasons.push(userIdx > destIdx ? '整体消费略低于预算，体验可以升级' : '当地消费略高于预算，可适当精简');
  }

  // 天数适配（最高 +10）
  if (prefs.days >= dest.minDays) {
    score += 10;
    reasons.push(`${prefs.days} 天行程从容，足以深度游玩`);
  } else if (prefs.days >= dest.minDays - 1) {
    score += 5;
    reasons.push('行程稍紧凑，但可覆盖核心亮点');
  }

  return { score: Math.min(100, score), reasons };
}

/** 通用时段模板，按当天主题组织早/午/晚安排 */
const DAY_TEMPLATES = [
  {
    title: (i) => (i === 0 ? '抵达 · 初探' : '市区经典'),
    morning: (dest) => `${dest.name} 老城/中心街区漫步，感受在地氛围`,
    afternoon: () => '品尝当地特色午餐，前往核心地标参观',
    evening: () => '逛本地夜市/老街，尝地道小吃，看夜景',
  },
  {
    title: () => '经典必游',
    morning: () => '早起前往最著名的核心景点（建议 9 点前避开人流）',
    afternoon: () => '午餐后游览第二大地标 / 博物馆 / 历史街区',
    evening: () => '日落观景或乘船/夜游，享用特色晚餐',
  },
  {
    title: () => '周边探索',
    morning: () => '安排周边一日游或城郊精华景区',
    afternoon: () => '下午继续周边徒步/骑行/小众点位',
    evening: () => '返回市区，夜市觅食，休息放松',
  },
  {
    title: () => '深入体验',
    morning: () => '参与本地体验：手工、烹饪、民俗或演出',
    afternoon: () => '预留自由活动，逛市场买伴手礼',
    evening: () => '特色餐厅告别晚餐，整理照片',
  },
  {
    title: () => '悠闲收尾',
    morning: () => '睡到自然醒，慢悠悠吃个早午餐',
    afternoon: () => '市区咖啡馆/公园发呆，或补漏景点',
    evening: () => '为返程做准备，早睡养足精神',
  },
];

/** 用真实亮点替换模板中的占位内容，让行程贴合目的地 */
function fillSlots(dest, template) {
  const hl = dest.highlights;
  const pick = (offset) => (hl && hl.length ? hl[(offset) % hl.length] : '');
  const morning = template.morning(dest);
  const afternoon = template.afternoon();
  const evening = template.evening();
  // 若行程太泛（未含真实景点），用亮点补充
  return {
    morning: morning.includes('核心') ? `${pick(0)}` : morning,
    afternoon: afternoon.includes('地标') ? `${pick(1)}` : afternoon,
    evening,
  };
}

/**
 * 演示模式：为目的地编排 N 天行程（严格 N 天，每天早/午/晚）。
 * @param {object} dest 目的地对象（含 name/highlights）
 * @param {number} days 用户出行天数
 */
function buildItinerary(dest, days) {
  const n = Math.max(1, Math.min(30, Number(days) || 5));
  const list = [];
  for (let i = 0; i < n; i++) {
    const tpl = DAY_TEMPLATES[i % DAY_TEMPLATES.length];
    const first = i === 0;
    const last = i === n - 1;
    list.push({
      day: i + 1,
      title: first ? '抵达 · 初探' : last ? '悠闲收尾 · 返程' : `第 ${i + 1} 天`,
      slots: fillSlots(dest, tpl),
    });
  }
  return list;
}

/** 生成预算估算文案 */
function estimateBudget(dest, prefs) {
  const partyKey = prefs.party <= 1 ? 1 : prefs.party <= 2 ? 2 : prefs.party <= 4 ? 3 : 4;
  const total = Math.round(
    prefs.days * dest.dailyCost * BUDGET_FACTOR[prefs.budget] * PARTY_FACTOR[partyKey]
  );
  return `约 ¥${total.toLocaleString('zh-CN')} / 人`;
}

/**
 * 演示模式主入口：根据偏好返回 3 个匹配推荐。
 * @param {object} prefs 与 AI 模式相同的偏好对象
 * @returns {object} 与 AI 模式结构一致的响应
 */
function recommend(prefs) {
  const scored = DESTINATIONS.map((dest) => {
    const { score, reasons } = scoreDestination(dest, prefs);
    return { dest, score, reasons };
  }).sort((a, b) => b.score - a.score);

  const recommendations = scored.slice(0, 3).map(({ dest, score, reasons }) => ({
    destination: ensureFullProvince(dest.name, dest.country),
    country: dest.country,
    score,
    summary: dest.summary,
    reasons: reasons.slice(0, 4),
    highlights: dest.highlights,
    bestTime: dest.bestTime,
    days: dest.minDays,
    budget: { total: estimateBudget(dest, prefs), level: prefs.budget },
    tips: dest.tips,
    tags: dest.tags,
    itinerary: buildItinerary(dest, prefs.days),
    image: findImage(dest.name),
  }));

  return {
    source: 'demo',
    note: '当前为演示模式，基于精选目的地库智能匹配。配置 ANTHROPIC_API_KEY 后可解锁 AI 深度个性化推荐。',
    recommendations,
  };
}

module.exports = { recommend, DESTINATIONS };
