const crypto = require('node:crypto');
const { sendError } = require('../utils/errors');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// 提供前端取得 CSRF Token
function issueCsrfToken(req, res) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  res.set('Cache-Control', 'no-store');

  return res.json({
    csrfToken: req.session.csrfToken,
  });
}

// 驗證所有會修改資料的請求
function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const expectedToken = req.session?.csrfToken;
  const receivedToken = req.get('X-CSRF-Token');

  if (!expectedToken || !receivedToken) {
    return sendError(
      res,
      403,
      'CSRF_INVALID',
      '請求驗證失敗，請重新取得驗證碼後再試'
    );
  }

  const expectedBuffer = Buffer.from(expectedToken, 'utf8');
  const receivedBuffer = Buffer.from(receivedToken, 'utf8');

  if (
    expectedBuffer.length !== receivedBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
  ) {
    return sendError(
      res,
      403,
      'CSRF_INVALID',
      '請求驗證失敗，請重新取得驗證碼後再試'
    );
  }

  next();
}

module.exports = {
  issueCsrfToken,
  csrfProtection,
};
