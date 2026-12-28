/**
 * 登入檢查與密碼工具
 *   loginRequired：沒登入回 401；帳號被停用就直接登出
 *   adminOnly    ：不是管理者回 403
 */
const bcrypt = require('bcryptjs');
const { appDb } = require('../db');
const { sendError } = require('../utils/errors');

const BCRYPT_ROUNDS = 12;
const MAX_USERNAME_LENGTH = 50;
// bcrypt 只看密碼前 72 bytes，超過的部分會被忽略（中文一個字 3 bytes）
const MAX_PASSWORD_BYTES = 72;
const MIN_PASSWORD_LENGTH = 8;

// 回傳給前端的使用者欄位（絕對不含 password_hash）
const USER_COLUMNS = `id, username, role, is_active, must_change_password, display_name,
                      department, email, created_at, last_login_at`;

/** 資料庫的 0/1 轉成 true/false，方便前端使用 */
function toUser(row) {
  return { ...row, is_active: Boolean(row.is_active), must_change_password: Boolean(row.must_change_password) };
}

function isPasswordTooLong(password) {
  return Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES;
}

/**
 * 檢查新密碼是否符合規定：至少 8 字、同時含英文字母與數字、不超過 72 bytes。
 * 符合回傳 null；不符合回傳 [錯誤代碼, 訊息]，可以直接丟給 sendError。
 */
function checkNewPassword(password) {
  if (typeof password !== 'string' || !password) return ['VALIDATION_ERROR', '請輸入密碼'];
  if (isPasswordTooLong(password)) return ['VALIDATION_ERROR', '密碼太長（最多 72 bytes，中文一個字算 3 bytes）'];
  if ([...password].length < MIN_PASSWORD_LENGTH || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return ['WEAK_PASSWORD', `密碼至少 ${MIN_PASSWORD_LENGTH} 個字，且需同時包含英文字母與數字`];
  }
  return null;
}

function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

const findActiveUser = appDb.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ? AND is_active = 1`);

// 瀏覽器有帶 sid cookie，但伺服器已經找不到登入狀態 → 視為逾時
function hasSessionCookie(req) {
  return /(?:^|;\s*)sid=/.test(req.headers.cookie || '');
}

function loginRequired(req, res, next) {
  const userId = req.session && req.session.userId;

  if (!userId) {
    // 只有 CSRF Token 的匿名 Session，不代表使用者曾經登入
    const hasAnonymousCsrfSession = Boolean(req.session?.csrfToken);

    const errorCode =
      hasSessionCookie(req) && !hasAnonymousCsrfSession
        ? 'SESSION_EXPIRED'
        : 'NOT_LOGGED_IN';

    return sendError(res, 401, errorCode);
  }
  
  // 角色、停用狀態每次都從資料庫重新讀，管理者停用帳號會立刻生效
  const user = findActiveUser.get(userId);
  if (!user) {
    return req.session.destroy(() => {
      res.clearCookie('sid');
      sendError(res, 401, 'ACCOUNT_DISABLED');
    });
  }
  req.user = toUser(user);
  next();
}

function adminOnly(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return sendError(res, 403, 'FORBIDDEN');
  next();
}

module.exports = {
  loginRequired,
  adminOnly,
  hashPassword,
  isPasswordTooLong,
  checkNewPassword,
  toUser,
  USER_COLUMNS,
  BCRYPT_ROUNDS,
  MAX_USERNAME_LENGTH,
};
