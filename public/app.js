/* 旅途 · AI 旅行推荐 — 前端交互与渲染 */

(function () {
  'use strict';

  // ---------- 状态 ----------
  function todayISO() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  const state = {
    date: todayISO(),
    days: 5,
    budget: '舒适型',
    styles: [],
    region: '不限',
    party: 2,
    notes: '',
  };

  // 单选分组与多选分组
  const MULTI_GROUPS = new Set(['styles']);

  // 认证视图模式
  let authMode = 'login'; // 'login' | 'register'

  // ---------- DOM ----------
  const $ = (sel) => document.querySelector(sel);
  const dateInput = $('#date');
  const notesInput = $('#notes');
  const btn = $('#recommend-btn');
  const loading = $('#loading');
  const errorBox = $('#form-error');
  const resultsSection = $('#results-section');
  const resultsSub = $('#results-sub');
  const modeNote = $('#mode-note');
  const results = $('#results');

  // 认证相关
  const authView = $('#auth-view');
  const appView = $('#app');
  const authUser = $('#auth-user');
  const userName = $('#user-name');
  const logoutBtn = $('#logout-btn');
  const authForm = $('#auth-form');
  const authUsername = $('#auth-username');
  const authPassword = $('#auth-password');
  const authSubmit = $('#auth-submit');
  const authTitle = $('#auth-title');
  const authSub = $('#auth-sub');
  const authError = $('#auth-error');
  const authSwitch = $('#auth-switch');
  const authToggle = $('#auth-toggle');

  // 聊天
  const chatFab = $('#chat-fab');
  const chatPanel = $('#chat-panel');
  const chatClose = $('#chat-close');
  const chatMessages = $('#chat-messages');
  const chatForm = $('#chat-form');
  const chatInput = $('#chat-input');
  const chatSend = $('#chat-send');
  const chatStatus = $('#chat-status');
  let chatReader = null; // 当前进行中的 SSE 读取器

  // ---------- 工具函数 ----------
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** 把 "2026-09-15" 格式化为 "9 月 15 日" */
  function formatDate(dateStr) {
    const parts = String(dateStr || '').split('-');
    if (parts.length !== 3) return '';
    const m = Number(parts[1]);
    const d = Number(parts[2]);
    if (!m || !d) return '';
    return `${m} 月 ${d} 日`;
  }

  /** 从出行日期取月份 */
  function monthFromDate(dateStr) {
    const m = Number(String(dateStr || '').split('-')[1]);
    return m >= 1 && m <= 12 ? m : new Date().getMonth() + 1;
  }

  /**
   * 解析「最佳季节」文本中的月份集合。
   * 支持：「3-5月、9-11月」「10月-次年3月」「全年皆宜」「6-8月（草原季）」等。
   * @returns {{months:Set<number>, all:boolean}}
   */
  function bestTimeMonths(text) {
    const months = new Set();
    const all = /全年|四季/.test(text);
    if (all) return { months, all };

    // 跨年区间：X月-次年Y月 → X..12 + 1..Y
    const crossYear = text.match(/(\d{1,2})\s*月\s*-\s*次年\s*(\d{1,2})\s*月/);
    if (crossYear) {
      const a = Number(crossYear[1]);
      const b = Number(crossYear[2]);
      for (let i = a; i <= 12; i++) months.add(i);
      for (let i = 1; i <= b; i++) months.add(i);
    }
    // 普通区间：X-Y月
    const ranges = text.match(/(\d{1,2})\s*-\s*(\d{1,2})\s*月/g) || [];
    ranges.forEach((r) => {
      const nums = r.replace(/月/g, '').split('-').map((s) => Number(s.trim()));
      if (nums.length === 2 && nums[0] >= 1 && nums[0] <= 12 && nums[1] >= 1 && nums[1] <= 12) {
        const [a, b] = nums;
        if (a <= b) for (let i = a; i <= b; i++) months.add(i);
      }
    });
    // 单月：X月
    const singles = text.match(/\d{1,2}\s*月/g) || [];
    singles.forEach((s) => {
      const m = Number(s.replace(/月/g, '').trim());
      if (m >= 1 && m <= 12) months.add(m);
    });
    return { months, all };
  }

  /**
   * 计算出行月份相对目的地最佳季节的匹配注记。
   * @returns {{text:string, cls:string}|null}
   */
  function seasonNote(bestTimeText, month) {
    if (!bestTimeText) return null;
    const { months, all } = bestTimeMonths(bestTimeText);
    if (all) return null; // 全年皆宜无需提示
    if (months.has(month)) return { text: '本月正当时', cls: 'is-hot' };
    // 相邻月份（±1）视为季节相近
    const adjacent = (m) => (months.has(m) || months.has(m + 12) || months.has(m - 12));
    if (adjacent(month - 1) || adjacent(month + 1)) return { text: '季节相近', cls: 'is-ok' };
    if (months.size) return { text: '非旺季', cls: 'is-quiet' };
    return null;
  }


  // ---------- 表单初始化 ----------
  function initForm() {
    dateInput.value = state.date;

    document.querySelectorAll('.chips').forEach((group) => {
      group.querySelectorAll('.chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          const groupName = group.dataset.group;
          const value = chip.dataset.value;
          if (groupName === 'styles') {
            chip.classList.toggle('is-active');
          } else {
            group.querySelectorAll('.chip').forEach((c) => c.classList.remove('is-active'));
            chip.classList.add('is-active');
          }
          readForm();
        });
      });
    });

    dateInput.addEventListener('change', () => {
      state.date = dateInput.value || todayISO();
    });

    notesInput.addEventListener('input', () => {
      state.notes = notesInput.value.trim();
    });

    readForm();
  }

  function readForm() {
    state.days = Number(currentActive('days')) || 5;
    state.budget = currentActive('budget') || '舒适型';
    state.region = currentActive('region') || '不限';
    state.party = Number(currentActive('party')) || 2;
    state.styles = Array.from(
      document.querySelectorAll('.chips[data-group="styles"] .chip.is-active')
    ).map((c) => c.dataset.value);
  }

  function currentActive(group) {
    const chip = document.querySelector(`.chips[data-group="${group}"] .chip.is-active`);
    return chip ? chip.dataset.value : null;
  }

  // ---------- 结果渲染 ----------
  function mediaHtml(rec, index) {
    const hasImage = Boolean(rec.image);
    // 图片兜底：无图或图片加载失败时，居中显示完整目的地名
    const fallback = `<div class="media-fallback media-gradient-${index % 4}"${hasImage ? ' hidden' : ''}><span class="fallback-name">${esc(rec.destination)}</span></div>`;
    const img = hasImage
      ? `<img class="media-img" src="${esc(rec.image)}" alt="${esc(rec.destination)}" loading="lazy" onerror="var m=this.parentElement;this.remove();m.firstElementChild.hidden=false;var t=m.nextElementSibling;if(t)t.remove()" />`
      : '';
    return `<div class="rec-media">${img}${fallback}</div>`;
  }

  function cardHtml(rec, index) {
    const budgetTotal = rec.budget && rec.budget.total ? rec.budget.total : '—';
    // 出行月份 vs 目的地最佳季节 的匹配注记
    const season = seasonNote(rec.bestTime, monthFromDate(state.date));
    const seasonNoteHtml = season
      ? `<span class="season-tag ${season.cls}">${season.text}</span>`
      : '';
    // 标题覆盖层：仅在展示照片时叠加在底部（无图时由兜底区居中显示全称，避免重复）
    const titleHtml = rec.image ? `
        <div class="rec-title">
          <div class="rec-name">${esc(rec.destination)}</div>
          <div class="rec-country">${esc(rec.country)}</div>
        </div>` : '';
    return `
      <article class="rec-card" style="animation-delay:${index * 90}ms">
        ${mediaHtml(rec, index)}
        ${titleHtml}
        <div class="rec-score">${Math.round(rec.score)}% 匹配</div>
        <div class="rec-body">
          ${rec.summary ? `<p class="rec-summary">${esc(rec.summary)}</p>` : ''}
          ${rec.reasons && rec.reasons.length
            ? `<div class="rec-block"><div class="rec-block-title">为什么适合你</div><ul class="rec-reasons">${rec.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>`
            : ''}
          ${rec.highlights && rec.highlights.length
            ? `<div class="rec-block"><div class="rec-block-title">必玩亮点</div><div class="rec-highlights">${rec.highlights.map((h) => `<span>${esc(h)}</span>`).join('')}</div></div>`
            : ''}
          <div class="rec-meta">
            <div class="rec-meta-item"><div class="rec-meta-label">最佳季节</div><div class="rec-meta-value">${esc(rec.bestTime || '—')}${seasonNoteHtml}</div></div>
            <div class="rec-meta-item"><div class="rec-meta-label">你的行程</div><div class="rec-meta-value">${esc(state.days)} 天</div></div>
            <div class="rec-meta-item"><div class="rec-meta-label">预算估算</div><div class="rec-meta-value">${esc(budgetTotal)}</div></div>
          </div>
          ${itineraryHtml(rec)}
          ${rec.tips && rec.tips.length
            ? `<div class="rec-block"><div class="rec-block-title">出行建议</div><ul class="rec-tips">${rec.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`
            : ''}
          ${rec.tags && rec.tags.length
            ? `<div class="rec-block"><div class="rec-block-title">标签</div><div class="rec-tags">${rec.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div></div>`
            : ''}
        </div>
      </article>
    `;
  }

  /** 行程区块：默认折叠，展开后按天 + 早/午/晚显示 */
  function itineraryHtml(rec) {
    const itin = Array.isArray(rec.itinerary) ? rec.itinerary : [];
    if (!itin.length) return '';

    const days = itin.map((d) => {
      const slots = d.slots || {};
      const slot = (label, key) => {
        const v = esc(slots[key]);
        return v ? `<div class="itin-slot"><span class="itin-slot-label">${label}</span><span class="itin-slot-text">${v}</span></div>` : '';
      };
      return `
        <div class="itin-day">
          <div class="itin-day-title">第 ${d.day} 天 · ${esc(d.title || `第 ${d.day} 天`)}</div>
          ${slot('早上', 'morning')}
          ${slot('下午', 'afternoon')}
          ${slot('晚上', 'evening')}
        </div>
      `;
    }).join('');

    return `
      <div class="rec-block itin-block">
        <button type="button" class="itin-toggle" data-open="0" aria-expanded="false">
          <span class="rec-block-title">行程安排 · ${itin.length} 天</span>
          <span class="itin-arrow">▾</span>
        </button>
        <div class="itin-content" hidden>${days}</div>
      </div>
    `;
  }

  // 行程折叠展开（事件委托，避免重复绑定）
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.itin-toggle');
    if (!btn) return;
    const content = btn.nextElementSibling;
    const isOpen = content.hidden === false;
    content.hidden = isOpen;
    btn.dataset.open = isOpen ? '0' : '1';
    btn.setAttribute('aria-expanded', String(!isOpen));
    btn.querySelector('.itin-arrow').style.transform = isOpen ? '' : 'rotate(180deg)';
  });

  function render(data) {
    results.innerHTML = '';
    const list = Array.isArray(data.recommendations) ? data.recommendations : [];

    const dateLabel = formatDate(state.date);
    resultsSub.textContent = `${dateLabel ? dateLabel + ' 出行 · ' : ''}${
      data.source === 'ai'
        ? '根据你的偏好，由 Claude 深度定制'
        : '根据你的偏好智能匹配 · 精选目的地'
    }`;

    modeNote.hidden = data.source !== 'demo' || !data.note;
    modeNote.textContent = data.note || '';

    list.forEach((rec, i) => {
      results.insertAdjacentHTML('beforeend', cardHtml(rec, i));
    });

    resultsSection.hidden = false;
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- 登录态切换 ----------
  function setAuthMode(mode) {
    authMode = mode;
    if (mode === 'register') {
      authTitle.textContent = '创建账号';
      authSub.textContent = '注册后即可开启你的 AI 旅行推荐';
      authSubmit.textContent = '注 册';
      authSwitch.innerHTML = '已有账号？<a href="#" id="auth-toggle">直接登录</a>';
      authPassword.autocomplete = 'new-password';
    } else {
      authTitle.textContent = '欢迎回来';
      authSub.textContent = '登录后开启你的 AI 旅行推荐';
      authSubmit.textContent = '登 录';
      authSwitch.innerHTML = '还没有账号？<a href="#" id="auth-toggle">注册一个</a>';
      authPassword.autocomplete = 'current-password';
    }
    authError.hidden = true;
    // 重新绑定切换链接
    document.getElementById('auth-toggle').addEventListener('click', (e) => {
      e.preventDefault();
      setAuthMode(authMode === 'login' ? 'register' : 'login');
    });
  }

  function showApp(username) {
    authView.hidden = true;
    appView.hidden = false;
    authUser.hidden = false;
    userName.textContent = `你好，${username}`;
    chatFab.hidden = false; // 登录后显示对话入口
  }

  function showAuthView(message) {
    appView.hidden = true;
    authUser.hidden = true;
    authView.hidden = false;
    chatFab.hidden = true;
    closeChat(); // 退出/登出时收起聊天面板
    if (message) {
      authError.textContent = message;
      authError.hidden = false;
    } else {
      authError.hidden = true;
    }
  }

  // 登录 / 注册提交
  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    authError.hidden = true;
    authSubmit.disabled = true;

    const payload = {
      username: authUsername.value.trim(),
      password: authPassword.value,
    };

    try {
      const res = await fetch(`/api/auth/${authMode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401 && authMode === 'login') {
        authError.textContent = '用户名或密码不正确';
        authError.hidden = false;
        return;
      }
      if (!res.ok) {
        authError.textContent = data.error || '操作失败，请稍后重试';
        authError.hidden = false;
        return;
      }

      // 成功 → 进入应用
      authUsername.value = '';
      authPassword.value = '';
      showApp(data.user && data.user.username);
    } finally {
      authSubmit.disabled = false;
    }
  });

  // 退出
  logoutBtn.addEventListener('click', async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (_) { /* 忽略网络错误 */ }
    showAuthView();
    resultsSection.hidden = true;
    results.innerHTML = '';
  });

  // ---------- 提交 ----------
  async function submit() {
    errorBox.hidden = true;
    btn.disabled = true;
    loading.hidden = false;

    try {
      const res = await fetch('/api/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      });
      // 会话过期 → 回到登录视图
      if (res.status === 401) {
        showAuthView('登录已过期，请重新登录');
        return;
      }
      if (!res.ok) throw new Error(`服务响应异常（${res.status}）`);
      const data = await res.json();

      // 让加载动画至少展示片刻，避免闪烁
      await new Promise((r) => setTimeout(r, 450));
      render(data);
    } catch (err) {
      errorBox.textContent = `出错了：${err.message || '请稍后重试'}`;
      errorBox.hidden = false;
    } finally {
      loading.hidden = true;
      btn.disabled = false;
    }
  }

  btn.addEventListener('click', submit);

  // ---------- 实时 AI 对话 ----------
  function appendMessage(role, text) {
    const wrap = document.createElement('div');
    wrap.className = `msg ${role}`;
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.textContent = text;
    wrap.appendChild(bubble);
    chatMessages.appendChild(wrap);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    return bubble;
  }

  function openChat() {
    chatPanel.hidden = false;
    // 首次打开时给一条问候
    if (!chatMessages.childElementCount) {
      appendMessage('ai', '你好，我是「旅途」AI 助手 ✦\n\n想去哪里？告诉我时间、天数、预算或偏好，我来为你规划。');
    }
    chatInput.focus();
  }

  function closeChat() {
    chatPanel.hidden = true;
    // 中止进行中的流
    if (chatReader) {
      try { chatReader.cancel(); } catch (_) { /* 忽略 */ }
      chatReader = null;
    }
    chatSend.disabled = false;
    chatInput.disabled = false;
    chatInput.value = '';
    chatStatus.textContent = '随时为你解答旅行问题';
  }

  chatFab.addEventListener('click', openChat);
  chatClose.addEventListener('click', closeChat);

  /** 解析 SSE 分块，返回文本增量数组 */
  function parseSSE(chunk) {
    const lines = chunk.split('\n');
    const texts = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith('data:')) {
        try {
          const data = JSON.parse(line.slice(5).trim());
          if (data && typeof data.text === 'string') texts.push(data.text);
        } catch (_) { /* 忽略解析失败的分块 */ }
      }
    }
    return texts;
  }

  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text || chatInput.disabled) return;

    chatInput.value = '';
    chatInput.disabled = true;
    chatSend.disabled = true;
    chatStatus.textContent = '正在思考…';

    appendMessage('user', text);

    // AI 气泡（流式填充）
    const bubble = appendMessage('ai', '');
    bubble.classList.add('typing-caret');
    let full = '';

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });

      if (res.status === 401) {
        bubble.textContent = '登录已过期，请重新登录。';
        bubble.classList.remove('typing-caret');
        showAuthView('登录已过期，请重新登录');
        return;
      }
      if (!res.ok || !res.body) {
        throw new Error(`服务异常（${res.status}）`);
      }

      chatReader = res.body.getReader();
      const decoder = new TextDecoder();
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { done, value } = await chatReader.read();
        if (done) break;
        const texts = parseSSE(decoder.decode(value, { stream: true }));
        for (const t of texts) {
          full += t;
          bubble.textContent = full;
          chatMessages.scrollTop = chatMessages.scrollHeight;
        }
      }
      chatReader = null;

      if (!full) {
        bubble.textContent = '（没有收到回复，请稍后再试）';
      }
      chatStatus.textContent = '随时为你解答旅行问题';
    } catch (err) {
      if (err.name !== 'AbortError') {
        bubble.textContent = full || '出了点问题，请稍后重试。';
        chatStatus.textContent = '随时为你解答旅行问题';
      }
    } finally {
      bubble.classList.remove('typing-caret');
      chatInput.disabled = false;
      chatSend.disabled = false;
      chatInput.focus();
    }
  });

  // ---------- 启动 ----------
  initForm();
  setAuthMode('login');

  // 启动时探测登录态：已登录进入应用，否则停在登录视图
  fetch('/api/auth/me', { credentials: 'same-origin' })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && data.user) {
        showApp(data.user.username);
      } else {
        showAuthView();
      }
    })
    .catch(() => showAuthView());
})();
