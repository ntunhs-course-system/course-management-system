const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { sendError } = require('../utils/errors');

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// 已登入使用者以帳號計算；未登入使用者以 IP 計算
function getClientKey(req) {
  if (req.session?.userId) {
    return `user:${req.session.userId}`;
  }

  return `ip:${ipKeyGenerator(req.ip)}`;
}

// 全部 API 的基本請求限制
const apiLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 600,
  keyGenerator: getClientKey,
  standardHeaders: 'draft-7',
  legacyHeaders: false,

  handler: (req, res) => {
    return sendError(
      res,
      429,
     'TOO_MANY_REQUESTS',
      'API 請求次數過多，請稍後再試'
    );
  },
});

// 前端頁面 fallback 路由的請求限制
const frontendLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 600,
  keyGenerator: getClientKey,
  standardHeaders: 'draft-7',
  legacyHeaders: false,

  handler: (req, res) => {
    return sendError(
      res,
      429,
      'TOO_MANY_REQUESTS',
      '網頁請求次數過多，請稍後再試'
    );
  },
});

// 另外限制會修改資料的請求
const apiWriteLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: 120,
  keyGenerator: getClientKey,
  standardHeaders: 'draft-7',
  legacyHeaders: false,

  // 查詢請求不計入這項限制
  skip: (req) => ['GET', 'HEAD', 'OPTIONS'].includes(req.method),

  handler: (req, res) => {
    return sendError(
      res,
      429,
     'TOO_MANY_REQUESTS',
      '資料異動請求次數過多，請稍後再試'
    );
  },
});

module.exports = {
  apiLimiter,
  apiWriteLimiter,
  frontendLimiter,
};
