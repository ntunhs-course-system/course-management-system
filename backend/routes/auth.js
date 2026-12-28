/**
 * 登入相關 API（掛在 /api/auth）
 *   POST /login      登入
 *   POST /logout     登出
 *   GET  /me         目前登入的使用者
 *   PUT  /password   變更自己的密碼
 *   PUT  /profile    修改自己的電子郵件
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { appDb } = require('../db');
const {
  loginRequired, hashPassword, isPasswordTooLong, checkNewPassword, toUser, USER_COLUMNS,
  BCRYPT_ROUNDS, MAX_USERNAME_LENGTH,
} = require('../middleware/auth');
const { sendError } = require('../utils/errors');
const {
  issueCsrfToken,
  csrfProtection,
} = require('../middleware/csrf');

const router = express.Router();
// 取得 CSRF Token，供前端發送修改資料的請求時使用
router.get('/csrf', issueCsrfToken);
const FIFTEEN_MINUTES = 15 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 被擋時回傳 retry_after（秒），前端可以顯示要等多久
function lockedHandler(code) {
  return (req, res) => {
    const resetTime = req.rateLimit && req.rateLimit.resetTime;
    const retryAfter = resetTime ? Math.max(1, Math.ceil((resetTime - Date.now()) / 1000)) : 15 * 60;
    sendError(res, 429, code, undefined, { retry_after: retryAfter });
  };
}

// 校園網路很多人共用同一個對外 IP，所以用「IP + 帳號」計次：
// 同一個帳號 15 分鐘內最多失敗 5 次（登入成功不算）
const loginLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${req.body.username.trim()}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: lockedHandler('ACCOUNT_LOCKED'),
});

// 同一個 IP 換很多帳號亂試，另外用比較寬的上限擋
const loginIpLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 100,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: lockedHandler('TOO_MANY_REQUESTS'),
});

const findUserByName = appDb.prepare('SELECT id, password_hash, is_active FROM users WHERE username = ?');
const findUser = appDb.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`);
const touchLastLogin = appDb.prepare("UPDATE users SET last_login_at = datetime('now', 'localtime') WHERE id = ?");

// 帳號不存在時也比對一次密碼，避免從回應時間猜出帳號是否存在
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_ROUNDS);

// 格式檢查放在次數限制前面：格式錯的請求不比對密碼，也不算進嘗試次數
function validateLoginBody(req, res, next) {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    return sendError(res, 400, 'VALIDATION_ERROR', '請輸入帳號和密碼');
  }
  if (username.length > MAX_USERNAME_LENGTH || isPasswordTooLong(password)) {
    return sendError(res, 400, 'VALIDATION_ERROR', '帳號或密碼太長');
  }
  next();
}

router.post('/login', csrfProtection, validateLoginBody, loginIpLimiter, loginLimiter, async (req, res, next) => {
  try {
    const row = findUserByName.get(req.body.username.trim());
    const ok = await bcrypt.compare(req.body.password, row ? row.password_hash : DUMMY_HASH);
    // 帳號不存在、密碼錯、帳號停用都回同一個 code，別人猜不出哪些帳號存在
    if (!row || !ok || !row.is_active) return sendError(res, 401, 'INVALID_CREDENTIALS');

    // 換新的 session id，避免 session fixation
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = row.id; // 只存 id，角色每次由 loginRequired 從資料庫重新讀
      touchLastLogin.run(row.id);
      res.json({ ok: true, user: toUser(findUser.get(row.id)) });
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', csrfProtection, (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('sid');
    res.json({ ok: true });
  });
});

router.get('/me', loginRequired, (req, res) => {
  res.json(req.user);
});

// 舊密碼打錯也要計次：有人借用沒登出的電腦，不能一直猜原本的密碼
const changePasswordLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `user:${req.user.id}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: lockedHandler('TOO_MANY_REQUESTS'),
});

function validatePasswordBody(req, res, next) {
  const { current_password: current, new_password: newPassword } = req.body || {};
  if (typeof current !== 'string' || !current) {
    return sendError(res, 400, 'VALIDATION_ERROR', '請輸入目前的密碼');
  }
  if (isPasswordTooLong(current)) return sendError(res, 400, 'VALIDATION_ERROR', '密碼太長');
  const bad = checkNewPassword(newPassword);
  if (bad) return sendError(res, 400, ...bad);
  if (newPassword === current) return sendError(res, 400, 'WEAK_PASSWORD', '新密碼不能和目前的密碼一樣');
  next();
}

const getPasswordHash = appDb.prepare('SELECT password_hash FROM users WHERE id = ?');
const updatePassword = appDb.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?');
// 同一個帳號在其他裝置的登入狀態
const deleteOtherSessions = appDb.prepare(
  "DELETE FROM sessions WHERE sid <> ? AND json_extract(sess, '$.userId') = ?",
);

// 只能改自己的密碼：改誰一律看登入的人（req.user.id），不看 body
router.put('/password', csrfProtection, loginRequired, validatePasswordBody, changePasswordLimiter, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { password_hash: oldHash } = getPasswordHash.get(userId);
    if (!(await bcrypt.compare(req.body.current_password, oldHash))) {
      return sendError(res, 400, 'WRONG_PASSWORD');
    }
    updatePassword.run(await hashPassword(req.body.new_password), userId);

    // 換新的 session id，並把其他裝置登出（密碼可能就是在別的裝置被偷看到的）
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = userId;
      req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        deleteOtherSessions.run(req.sessionID, userId);
        res.json({ ok: true });
      });
    });
  } catch (err) {
    next(err);
  }
});

const updateEmail = appDb.prepare('UPDATE users SET email = ? WHERE id = ?');

// 學生與管理者都只能改自己的電子郵件；姓名、系所由管理者維護
router.put('/profile', csrfProtection, loginRequired, (req, res) => {
  const { email } = req.body || {};
  if (typeof email !== 'string') return sendError(res, 400, 'VALIDATION_ERROR', '請提供 email');
  const value = email.trim();
  if (value && (value.length > 100 || !EMAIL_RE.test(value))) {
    return sendError(res, 400, 'VALIDATION_ERROR', '電子郵件格式錯誤');
  }
  updateEmail.run(value || null, req.user.id);
  res.json(toUser(findUser.get(req.user.id)));
});

module.exports = router;
