/**
 * 學生預選清單 API（掛在 /api/wishlist，需要登入）
 *   GET    /             取得自己的預選清單（含衝堂標記、衝堂明細、學分統計）
 *   POST   /             加入一門課  body: { course_id }
 *   DELETE /:courseId    移除一門課
 *   DELETE /             清空
 *
 * 每次異動後都回傳最新的清單摘要，前端直接用回傳值重畫畫面，不用再查一次。
 */
const express = require('express');
const { courseDb, appDb } = require('../db');
const { csrfProtection } = require('../middleware/csrf');
const { sendError } = require('../utils/errors');
const { COURSE_ID_RE } = require('../utils/validate');
const {
  addToWishlist, removeFromWishlist, clearWishlist, getWishlistSummary,
} = require('../../database/wishlist');

const router = express.Router();

/** 課程 id 格式不對就回 400，回傳 false 表示已經回應過了 */
function checkCourseId(id, res) {
  if (typeof id !== 'string' || !COURSE_ID_RE.test(id)) {
    sendError(res, 400, 'VALIDATION_ERROR', '課程 id 格式錯誤');
    return false;
  }
  return true;
}

router.get('/', (req, res) => {
  res.json(getWishlistSummary(courseDb, appDb, req.user.id));
});

router.post('/', csrfProtection, (req, res) => {
  const courseId = req.body && req.body.course_id;
  if (!checkCourseId(courseId, res)) return;
  const added = addToWishlist(courseDb, appDb, req.user.id, courseId);
  res.status(added ? 201 : 200).json({ added, ...getWishlistSummary(courseDb, appDb, req.user.id) });
});

// 「清空」必須寫在 /:courseId 前面
router.delete('/', csrfProtection, (req, res) => {
  const removed = clearWishlist(appDb, req.user.id);
  res.json({ removed, ...getWishlistSummary(courseDb, appDb, req.user.id) });
});

router.delete('/:courseId', csrfProtection, (req, res) => {
  if (!checkCourseId(req.params.courseId, res)) return;
  const removed = removeFromWishlist(appDb, req.user.id, req.params.courseId);
  res.json({ removed, ...getWishlistSummary(courseDb, appDb, req.user.id) });
});

module.exports = router;
