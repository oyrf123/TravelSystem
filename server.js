/**
 * AI 智能旅行推荐系统 — 后端服务
 *
 * POST /api/recommend  生成旅行推荐（需登录，优先 Claude API，失败自动回退演示模式）
 * POST /api/auth/*     注册 / 登录 / 退出 / 当前用户
 * GET  /api/health     健康检查
 * GET  /               静态托管前端页面
 */

require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');

const { recommendViaAI } = require('./lib/claude');
const { recommend: demoRecommend } = require('./lib/demo');
const { createUser, verifyCredentials } = require('./lib/users');
const { streamChatReply, demoReply } = require('./lib/chat');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 会话中间件：httpOnly cookie，JS 无法读取
const SESSION_SECRET = process.env.SESSION_SECRET || 'dev-secret-please-change-in-env';
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000 }, // 7 天
}));

/** 认证中间件：未登录返回 401 */
function requireAuth(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.status(401).json({ error: '请先登录' });
}

const BUDGETS = ['经济型', '舒适型', '高端型'];
const REGIONS = ['不限', '国内', '亚洲', '欧洲', '美洲', '大洋洲', '非洲'];
const MAX_STYLES = 8;

/** 清洗并校验偏好参数，非法输入抛 400 */
function sanitizePrefs(body) {
  // 出行日期：具体到某一天，形如 "2026-09-15"；月份从日期推导用于季节匹配
  const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date.trim())
    ? body.date.trim()
    : '';
  let month = new Date().getMonth() + 1;
  if (date) {
    const m = Number(date.slice(5, 7));
    if (m >= 1 && m <= 12) month = m;
  }

  const prefs = {
    date,
    month,
    days: Math.min(30, Math.max(1, Number(body.days) || 5)),
    budget: BUDGETS.includes(body.budget) ? body.budget : '舒适型',
    styles: Array.isArray(body.styles) ? body.styles.filter((s) => typeof s === 'string').slice(0, MAX_STYLES) : [],
    region: REGIONS.includes(body.region) ? body.region : '不限',
    party: Math.min(50, Math.max(1, Number(body.party) || 2)),
    notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 200) : '',
  };
  return prefs;
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', ai: Boolean(process.env.ANTHROPIC_API_KEY), time: new Date().toISOString() });
});

// ---------- 认证 ----------
// 注册（成功后自动登录）
app.post('/api/auth/register', (req, res) => {
  const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  try {
    const user = createUser(username, password);
    req.session.userId = user.username;
    req.session.username = user.username;
    return res.status(201).json({ ok: true, user: { username: user.username } });
  } catch (err) {
    if (err.code === 'DUPLICATE') return res.status(409).json({ error: err.message });
    if (err.code === 'INVALID') return res.status(400).json({ error: err.message });
    console.error('[注册失败]', err.message);
    return res.status(500).json({ error: '注册失败，请稍后重试' });
  }
});

// 登录（统一报错，避免用户名枚举）
app.post('/api/auth/login', (req, res) => {
  const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  const user = verifyCredentials(username, password);
  if (!user) return res.status(401).json({ error: '用户名或密码不正确' });

  req.session.userId = user.username;
  req.session.username = user.username;
  return res.json({ ok: true, user: { username: user.username } });
});

// 退出
app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// 当前用户
app.get('/api/auth/me', (req, res) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: '未登录' });
  return res.json({ user: { username: req.session.userId } });
});

app.post('/api/recommend', requireAuth, async (req, res) => {
  const prefs = sanitizePrefs(req.body);

  // 优先调用 Claude API，失败则优雅回退到演示模式
  try {
    const result = await recommendViaAI(prefs);
    return res.json(result);
  } catch (err) {
    // 错误详情只写入服务端日志，避免泄露内部信息；客户端得到演示模式兜底
    console.error(`[AI 推荐失败，回退演示模式] code=${err.code || 'UNKNOWN'} message=${err.message}`);
  }

  return res.json(demoRecommend(prefs));
});

// ---------- 实时 AI 对话（SSE） ----------
const CHAT_MAX_HISTORY = 20; // 保留最近 20 轮

/** 发送一条 SSE 事件 */
function sseSend(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

app.post('/api/chat', requireAuth, async (req, res) => {
  const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
  if (!message) return res.status(400).json({ error: '消息不能为空' });
  if (message.length > 500) return res.status(400).json({ error: '消息过长（最多 500 字）' });

  // 会话级对话历史（内存）
  if (!Array.isArray(req.session.chatHistory)) req.session.chatHistory = [];
  const history = req.session.chatHistory;

  // 设置 SSE 头
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('\n');

  let closed = false;
  req.on('close', () => { closed = true; });

  // 构造本轮消息数组（历史 + 当前问题）
  const messages = [...history, { role: 'user', content: message }];

  const finish = (source, full) => {
    if (closed) return;
    // 记录到历史
    history.push({ role: 'user', content: message });
    history.push({ role: 'assistant', content: full });
    while (history.length > CHAT_MAX_HISTORY) history.shift();
    req.session.chatHistory = history;

    if (!closed) {
      sseSend(res, 'done', { source, full });
      res.end();
    }
  };

  try {
    const full = await streamChatReply(messages, (delta) => {
      if (!closed) sseSend(res, 'delta', { text: delta });
    });
    if (!closed) finish('ai', full);
  } catch (err) {
    if (err.code !== 'NO_KEY') {
      console.error(`[AI 对话失败，回退演示模式] code=${err.code || 'UNKNOWN'} message=${err.message}`);
    }
    // 演示兜底：一次性输出整段
    const full = demoReply(message);
    if (!closed) {
      sseSend(res, 'delta', { text: full });
      finish('demo', full);
    }
  }
});

// 404 兜底（非静态资源路径）
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✈️  AI 智能旅行推荐系统已启动`);
  console.log(`   → http://localhost:${PORT}`);
  console.log(`   AI 推荐：${process.env.ANTHROPIC_API_KEY ? '已启用 (Claude Opus 5)' : '未启用（演示模式）'}`);
});
