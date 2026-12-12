/**
 * Express 應用程式組裝
 * - 安全標頭、JSON body、Session（存在 SQLite）
 * - /api/* 路由
 * - 開發時順便提供 frontend 靜態檔，讓前後端同一個 origin（cookie 才能帶上）
 */
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const { loginRequired, adminOnly } = require('./middleware/auth');
const { sendError } = require('./utils/errors');
const { ValidationError, NotFoundError, AuthorizationError } = require('../database/errors');
const { appDb } = require('./db');
const { SqliteSessionStore } = require('./session-store');

function createApp() {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET 未設定或太短（至少 32 字）。請複製 .env.example 成 .env 並填入。');
  }

  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // 前端沒有 inline script，script 只允許同網域；style 允許 inline（前端有 style 屬性）。
  // 拿掉 upgrade-insecure-requests：用 http 部署時，瀏覽器會把資源改成 https 而載不到。
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'upgrade-insecure-requests': null,
      },
    },
  }));
  app.use(express.json({ limit: '100kb' }));

  app.use(session({
    name: 'sid',
    secret: process.env.SESSION_SECRET,
    store: new SqliteSessionStore(appDb),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: 2 * 60 * 60 * 1000, // 2 小時
    },
  }));

  // ---------- API ----------
  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.use('/api/auth', require('./routes/auth'));
  // 查課程、教室、預選都要先登入
  app.use('/api/courses', loginRequired, require('./routes/courses'));
  app.use('/api/rooms', loginRequired, require('./routes/rooms'));
  app.use('/api/wishlist', loginRequired, require('./routes/wishlist'));
  app.use('/api/admin/users', loginRequired, adminOnly, require('./routes/admin-users'));
  app.use('/api/admin/courses', loginRequired, adminOnly, require('./routes/admin-courses'));

  app.use('/api', (req, res) => sendError(res, 404, 'API_NOT_FOUND'));

  // 統一錯誤處理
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

  // ---------- 前端靜態檔（同一個 origin，瀏覽器會自動帶 cookie）----------
  const frontendDir = path.resolve(__dirname, '../frontend');
  app.use(express.static(frontendDir, {
    index: 'index.html',
    extensions: ['html'],
  }));

  // 未知非 API 路徑回到登入頁
  app.get('/{*splat}', (req, res) => {
    res.sendFile(path.join(frontendDir, 'index.html'));
  });

  return app;
}

module.exports = { createApp };
