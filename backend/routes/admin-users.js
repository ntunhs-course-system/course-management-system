/**
 * 管理者帳號管理 API（掛在 /api/admin/users，需要管理者）
 *   GET   /                      帳號清單（可依 role、is_active、keyword 篩選，分頁）
 *   POST  /                      新增帳號
 *   PATCH /:id                   修改帳號（姓名、系所、電子郵件、身分、啟用 / 停用）
 *   POST  /:id/reset-password    重設密碼（對方下次登入必須先改密碼）
 */
const express = require('express');
const { csrfProtection } = require('../middleware/csrf');
const { appDb } = require('../db');
const {
  hashPassword, checkNewPassword, toUser, USER_COLUMNS, MAX_USERNAME_LENGTH,
} = require('../middleware/auth');
const { sendError } = require('../utils/errors');
const { toInt, str, likePattern, pagination } = require('../utils/validate');

const router = express.Router();
const ROLES = ['student', 'admin'];
// 帳號只收英數字和 . _ -，避免看起來一樣但其實不同的帳號（全形、空白…）
const USERNAME_RE = /^[A-Za-z0-9._-]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 可以修改的個人資料欄位與長度上限
const PROFILE_FIELDS = { display_name: 30, department: 50, email: 100 };

/**
 * 整理 body 裡的個人資料欄位（只處理有給的欄位）。
 * 成功回傳 { 欄位: 值 }；格式錯回傳錯誤訊息字串。
 */
function readProfile(body) {
  const out = {};
  for (const [field, max] of Object.entries(PROFILE_FIELDS)) {
    if (body[field] === undefined) continue;
    if (body[field] !== null && typeof body[field] !== 'string') return `${field} 必須是文字`;
    const value = (body[field] || '').trim();
    if (value.length > max) return `${field} 最多 ${max} 個字`;
    if (field === 'email' && value && !EMAIL_RE.test(value)) return '電子郵件格式錯誤';
    out[field] = value || null;
  }
  return out;
}

const findUser = appDb.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`);
const usernameExists = appDb.prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE');
const insertUser = appDb.prepare(
  `INSERT INTO users (username, password_hash, role, must_change_password, display_name, department, email)
   VALUES (?, ?, ?, 1, ?, ?, ?)`,
);
const resetPassword = appDb.prepare('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?');
// 停用、改身分或重設密碼後，把這個人所有裝置都登出
const deleteUserSessions = appDb.prepare("DELETE FROM sessions WHERE json_extract(sess, '$.userId') = ?");

/** :id 必須是正整數且存在；放進 req.target */
function loadTarget(req, res, next) {
  const id = toInt(req.params.id, { min: 1, max: Number.MAX_SAFE_INTEGER });
  if (!id) return sendError(res, 400, 'VALIDATION_ERROR', '使用者 id 格式錯誤');
  const target = findUser.get(id);
  if (!target) return sendError(res, 404, 'NOT_FOUND', '找不到這個帳號');
  req.target = target;
  next();
}

router.get('/', (req, res) => {
  const q = req.query;
  const paging = pagination(q, { defaultSize: 20, maxSize: 100 });
  if (!paging) return sendError(res, 400, 'VALIDATION_ERROR', '查詢參數格式錯誤');

  const where = [];
  const params = [];
  if (q.role !== undefined && q.role !== '') {
    if (!ROLES.includes(q.role)) return sendError(res, 400, 'VALIDATION_ERROR', 'role 只能是 student 或 admin');
    where.push('role = ?');
    params.push(q.role);
  }
  if (q.is_active !== undefined && q.is_active !== '') {
    if (q.is_active !== 'true' && q.is_active !== 'false') {
      return sendError(res, 400, 'VALIDATION_ERROR', 'is_active 只能是 true 或 false');
    }
    where.push('is_active = ?');
    params.push(q.is_active === 'true' ? 1 : 0);
  }
  const keyword = str(q.keyword);
  if (keyword) {
    // 帳號、姓名、系所、電子郵件都可以搜尋
    const like = likePattern(keyword);
    where.push("(username LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\' OR department LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')");
    params.push(like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { total } = appDb.prepare(`SELECT COUNT(*) AS total FROM users ${whereSql}`).get(...params);
  const items = appDb.prepare(`SELECT ${USER_COLUMNS} FROM users ${whereSql} ORDER BY id LIMIT ? OFFSET ?`)
    .all(...params, paging.pageSize, (paging.page - 1) * paging.pageSize).map(toUser);
  res.json({ total, page: paging.page, page_size: paging.pageSize, items });
});

router.post('/', csrfProtection, async (req, res, next) => {
  try {
    const body = req.body || {};
    const name = typeof body.username === 'string' ? body.username.trim() : '';
    if (!name) return sendError(res, 400, 'VALIDATION_ERROR', '請輸入帳號');
    if (name.length > MAX_USERNAME_LENGTH || !USERNAME_RE.test(name)) {
      return sendError(res, 400, 'VALIDATION_ERROR', `帳號只能用英文、數字和 . _ -，最多 ${MAX_USERNAME_LENGTH} 字`);
    }
    if (!ROLES.includes(body.role)) return sendError(res, 400, 'VALIDATION_ERROR', 'role 只能是 student 或 admin');
    const bad = checkNewPassword(body.password);
    if (bad) return sendError(res, 400, ...bad);
    const profile = readProfile(body);
    if (typeof profile === 'string') return sendError(res, 400, 'VALIDATION_ERROR', profile);

    const hash = await hashPassword(body.password);
    // Alice 和 alice 算同一個帳號，不然登入時很容易搞混；查重和新增之間沒有 await，不會被插隊
    if (usernameExists.get(name)) return sendError(res, 409, 'USERNAME_TAKEN');
    const { lastInsertRowid } = insertUser.run(
      name, hash, body.role, profile.display_name ?? null, profile.department ?? null, profile.email ?? null,
    );
    res.status(201).json(toUser(findUser.get(Number(lastInsertRowid))));
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', csrfProtection, loadTarget, (req, res) => {
  const body = req.body || {};
  const changes = readProfile(body);
  if (typeof changes === 'string') return sendError(res, 400, 'VALIDATION_ERROR', changes);
  if (body.is_active !== undefined) {
    if (typeof body.is_active !== 'boolean') return sendError(res, 400, 'VALIDATION_ERROR', 'is_active 必須是 true 或 false');
    changes.is_active = body.is_active ? 1 : 0;
  }
  if (body.role !== undefined) {
    if (!ROLES.includes(body.role)) return sendError(res, 400, 'VALIDATION_ERROR', 'role 只能是 student 或 admin');
    changes.role = body.role;
  }
  if (Object.keys(changes).length === 0) return sendError(res, 400, 'VALIDATION_ERROR', '沒有要修改的欄位');

  // 管理者不能停用自己或改掉自己的管理者身分（會把自己鎖在外面）
  const isSelf = req.target.id === req.user.id;
  if (isSelf && (changes.is_active === 0 || (changes.role && changes.role !== 'admin'))) {
    return sendError(res, 400, 'CANNOT_MODIFY_SELF');
  }

  // 欄位名稱都來自程式裡的白名單，可以安全放進 SQL
  const columns = Object.keys(changes);
  appDb.prepare(`UPDATE users SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`)
    .run(...columns.map((c) => changes[c]), req.target.id);
  const roleChanged = changes.role && changes.role !== req.target.role;
  if (changes.is_active === 0 || roleChanged) deleteUserSessions.run(req.target.id);
  res.json(toUser(findUser.get(req.target.id)));
});

router.post('/:id/reset-password', csrfProtection, loadTarget, async (req, res, next) => {
  try {
    // 自己的密碼請用 PUT /api/auth/password（需要輸入目前的密碼）
    if (req.target.id === req.user.id) return sendError(res, 400, 'CANNOT_MODIFY_SELF');
    const newPassword = req.body && req.body.new_password;
    const bad = checkNewPassword(newPassword);
    if (bad) return sendError(res, 400, ...bad);
    resetPassword.run(await hashPassword(newPassword), req.target.id);
    deleteUserSessions.run(req.target.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
