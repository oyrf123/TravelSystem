/**
 * 用户存储层
 *
 * 用户账号持久化到 data/users.json（原子写：临时文件 + rename）。
 * 密码使用 bcryptjs 哈希存储，绝不保存明文。
 */

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const DATA_DIR = path.join(__dirname, '..', 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const BCRYPT_ROUNDS = 10;

// 用户名：3-20 字符，允许中文/英文/数字/下划线；密码 ≥ 6 位
const USERNAME_RE = /^[一-龥a-zA-Z0-9_]{3,20}$/;

/** 确保数据目录与文件存在 */
function ensureFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, '{}', 'utf8');
  }
}

/** 读取全部用户，返回 { username: {username, passwordHash, createdAt} } */
function loadUsers() {
  ensureFile();
  try {
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : {};
  } catch (err) {
    console.error('[用户存储] 读取 users.json 失败，重置为空', err.message);
    return {};
  }
}

/** 原子写入用户表 */
function saveUsers(users) {
  ensureFile();
  const tmp = `${USERS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(users, null, 2), 'utf8');
  fs.renameSync(tmp, USERS_FILE);
}

function findByUsername(username) {
  return loadUsers()[username] || null;
}

/**
 * 校验用户名/密码规则。
 * @returns {string|null} 错误文案或 null（通过）
 */
function validateInput(username, password) {
  if (typeof username !== 'string' || !USERNAME_RE.test(username)) {
    return '用户名需为 3-20 个字符（中英文、数字、下划线）';
  }
  if (typeof password !== 'string' || password.length < 6) {
    return '密码至少需要 6 位';
  }
  if (password.length > 64) {
    return '密码过长（最多 64 位）';
  }
  return null;
}

/**
 * 创建用户。重复用户名抛 code='DUPLICATE'。
 * @returns {{username:string, createdAt:string}} 新用户（不含哈希）
 */
function createUser(username, password) {
  const err = validateInput(username, password);
  if (err) {
    const e = new Error(err);
    e.code = 'INVALID';
    throw e;
  }

  const users = loadUsers();
  if (users[username]) {
    const e = new Error('该用户名已被注册');
    e.code = 'DUPLICATE';
    throw e;
  }

  const passwordHash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
  const user = { username, passwordHash, createdAt: new Date().toISOString() };
  users[username] = user;
  saveUsers(users);
  return { username: user.username, createdAt: user.createdAt };
}

/**
 * 校验凭据。
 * @returns {{username:string, createdAt:string}|null} 通过返回公开用户信息，否则 null
 */
function verifyCredentials(username, password) {
  if (typeof username !== 'string' || typeof password !== 'string') return null;
  const user = findByUsername(username);
  if (!user) return null;
  if (!bcrypt.compareSync(password, user.passwordHash)) return null;
  return { username: user.username, createdAt: user.createdAt };
}

module.exports = { createUser, verifyCredentials, findByUsername, validateInput };
