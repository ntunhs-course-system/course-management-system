/**
 * Express 應用程式組裝
 *   安全標頭 → JSON body → Session（存在 app.db）→ /api 路由 → 錯誤處理 → 前端靜態檔
 * 前端與 API 由同一個伺服器提供（同一個 origin），瀏覽器才會自動帶登入 cookie。
 */
const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const { loginRequired, adminOnly } = require('./middleware/auth');
const { sendError } = require('./utils/errors');
const { csrfProtection } = require('./middleware/csrf');
const {
  apiLimiter,
  apiWriteLimiter,
  frontendLimiter,
} = require('./middleware/rate-limit');
const { ValidationError, NotFoundError, AuthorizationError } = require('../database/errors');
const { appDb } = require('./db');
const { SqliteSessionStore } = require('./session-store');

const MIN_SECRET_LENGTH = 32;

/** 取得 session 簽章密鑰；開發時沒設定就隨機產生一組（重開後需要重新登入） */
function sessionSecret(isProd) {
  const secret = process.env.SESSION_SECRET || '';
  if (secret.length >= MIN_SECRET_LENGTH) return secret;
  if (isProd) throw new Error(`正式環境必須在 .env 設定 SESSION_SECRET（至少 ${MIN_SECRET_LENGTH} 字）`);
  console.warn('[提醒] 未設定 SESSION_SECRET，已暫時隨機產生；伺服器重開後需要重新登入。');
  return crypto.randomBytes(32).toString('hex');
}

function createApp() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // 前端沒有任何 inline script，可以開啟預設的內容安全政策（CSP）；
  // 關掉 upgrade-insecure-requests，避免用區網 IP（http）開啟時資源被強制改成 https
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  // 匯入課程一次會送比較多資料，單獨放寬上限；其他 API 維持 100kb
  app.use('/api/admin/courses/import', express.json({ limit: '2mb' }));
  app.use(express.json({ limit: '100kb' }));

  app.use(session({
    name: 'sid',
    secret: sessionSecret(isProd),
    store: new SqliteSessionStore(appDb),
    resave: false,
    saveUninitialized: false,
    rolling: true, // 有操作就延長，2 小時沒有任何請求才逾時
    cookie: { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 2 * 60 * 60 * 1000 },
  }));

    // API 全域請求頻率限制
  app.use('/api', apiLimiter, apiWriteLimiter);

  // 全部 API 的 CSRF 防護
  app.use('/api', csrfProtection);

  // ---------- API ----------
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/courses', loginRequired, require('./routes/courses'));
  app.use('/api/rooms', loginRequired, require('./routes/rooms'));
  app.use('/api/wishlist', loginRequired, require('./routes/wishlist'));
  app.use('/api/admin/users', loginRequired, adminOnly, require('./routes/admin-users'));
  app.use('/api/admin/courses', loginRequired, adminOnly, require('./routes/admin-courses'));
  app.use('/api', (req, res) => sendError(res, 404, 'API_NOT_FOUND'));

  // ---------- 統一錯誤處理（路由丟出的錯誤都會到這裡） ----------
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return sendError(res, 400, 'INVALID_JSON');
    if (err.type === 'entity.too.large') return sendError(res, 413, 'PAYLOAD_TOO_LARGE');
    if (err instanceof ValidationError) return sendError(res, 400, 'VALIDATION_ERROR', err.message);
    if (err instanceof NotFoundError) return sendError(res, 404, 'NOT_FOUND', err.message);
    if (err instanceof AuthorizationError) return sendError(res, 403, 'FORBIDDEN', err.message);
    const status = err.status || err.statusCode;
    if (status >= 400 && status < 500) return sendError(res, status, 'VALIDATION_ERROR');
    console.error(err);
    sendError(res, 500, 'INTERNAL_ERROR');
  });

  // ---------- 前端靜態檔 ----------
  const frontendDir = path.resolve(__dirname, '../frontend');
  app.use(express.static(frontendDir, { index: 'index.html', extensions: ['html'] }));
  // 不存在的頁面一律回到登入頁
  app.get('/{*splat}', frontendLimiter, (req, res) => res.sendFile(path.join(frontendDir, 'index.html')));
  return app;
}

module.exports = { createApp };
