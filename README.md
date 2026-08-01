# ✈️ AI 智能旅行推荐系统

简约大气的 AI 旅行推荐系统。根据你的出行月份、天数、预算、旅行风格等偏好，为你量身推荐最合适的旅行目的地。

## ✨ 功能

- **账号系统** — 支持注册 / 登录 / 退出，未登录无法使用旅行推荐；账号持久化保存
- **AI 个性化推荐** — 接入 Claude API（Claude Opus 5），基于偏好生成 3 个高度匹配的目的地及详细攻略
- **演示模式兜底** — 未配置 API Key 时，自动切换为内置 24+ 精选目的地库的规则打分推荐，功能完整可用
- **简约大气设计** — 暖白底色、深青主色、衬线大标题，留白充分，卡片式呈现

## 🚀 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 启动服务
npm start

# 3. 打开浏览器，注册一个账号后即可使用
# http://localhost:3000
```

> 首次使用需**注册账号**（用户名 + 密码）。未登录只能看到登录页，无法查询旅行推荐。

## 🔑 启用 AI 推荐（可选）

1. 复制环境变量模板并填入你的 Claude API Key：

```bash
cp .env.example .env
# 编辑 .env，填入：
# ANTHROPIC_API_KEY=sk-ant-...
```

2. 重启服务即可。未配置或调用失败时会自动回退到演示模式。

> 在 [platform.claude.com](https://platform.claude.com) 获取 API Key。

## 🔐 账号与安全说明

- **注册**：开放注册，用户名 3-20 字符（中英文、数字、下划线），密码至少 6 位
- **存储**：账号保存在本地 `data/users.json`（已 gitignore），密码经 bcrypt 哈希加密，绝不存明文
- **会话**：登录状态通过 `httpOnly` Cookie 保持，服务重启后需重新登录（账号仍保留）
- **会话密钥**：建议在 `.env` 中设置 `SESSION_SECRET` 随机字符串

## 📡 API

### `POST /api/recommend`

```json
{
  "month": 8,
  "days": 5,
  "budget": "舒适型",
  "styles": ["自然风光", "美食"],
  "region": "不限",
  "party": 2,
  "notes": "喜欢海边"
}
```

响应：

```json
{
  "source": "ai",
  "recommendations": [
    {
      "destination": "日本 · 京都",
      "country": "日本",
      "score": 92,
      "summary": "…",
      "reasons": ["…"],
      "highlights": ["…"],
      "bestTime": "3-5月、10-11月",
      "days": 5,
      "budget": { "total": "约 ¥8,000 / 人", "level": "舒适型" },
      "tips": ["…"],
      "tags": ["历史", "美食", "古都"],
      "image": "https://…"
    }
  ]
}
```

### `GET /api/health`

服务健康检查。

## 🗂 项目结构

```
├── server.js            # Express 服务 + API
├── lib/
│   ├── claude.js        # Claude API 调用（结构化输出）
│   ├── demo.js          # 演示目的地库 + 打分引擎
│   └── images.js        # 精选图片映射 + 渐变兜底
└── public/              # 前端（原生 HTML/CSS/JS）
```

## 🖥 技术栈

Node.js · Express · @anthropic-ai/sdk · 原生前端
