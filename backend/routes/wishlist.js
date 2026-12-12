/**
 * 學生預選清單 API
 * 掛在 /api/wishlist（需先登入）
 *
 * GET    /api/wishlist              取得自己的預選清單（含衝堂標記、學分統計）
 * POST   /api/wishlist              加入一門課  body: { course_id }
 * DELETE /api/wishlist/:courseId    從預選清單移除
 * DELETE /api/wishlist              清空自己的預選清單
 */
const express = require('express');
const { courseDb, appDb } = require('../db');
const { sendError } = require('../utils/errors');
const {
  addToWishlist,
  removeFromWishlist,
  clearWishlist,
  getWishlistSummary,
} = require('../../database/wishlist');

const router = express.Router();

// 課程 id 允許字母、數字、底線、連字號（來源資料是數字，管理者新增的是 A00001 這種）
const COURSE_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

function checkCourseId(id, res) {
  if (typeof id !== 'string' || !COURSE_ID_RE.test(id)) {
    sendError(res, 400, 'VALIDATION_ERROR', '課程 id 格式錯誤');
    return false;
  }
  return true;
}

/** 取得目前登入使用者的預選清單摘要 */
router.get('/', (req, res, next) => {
  try {
    const summary = getWishlistSummary(courseDb, appDb, req.user.id);
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

/** 加入預選：body 需帶 course_id */
router.post('/', (req, res, next) => {
  try {
    const courseId = req.body && req.body.course_id;
    if (!checkCourseId(courseId, res)) return;

    const added = addToWishlist(courseDb, appDb, req.user.id, courseId);
    const summary = getWishlistSummary(courseDb, appDb, req.user.id);
    res.status(added ? 201 : 200).json({ added, ...summary });
  } catch (err) {
    next(err);
  }
});

/** 清空自己的預選清單（必須放在 /:courseId 之前，否則 "clear" 會被當成 courseId） */
router.delete('/', (req, res, next) => {
  try {
    const removed = clearWishlist(appDb, req.user.id);
    res.json({ ok: true, removed });
  } catch (err) {
    next(err);
  }
});

/** 從預選清單移除一門課 */
router.delete('/:courseId', (req, res, next) => {
  try {
    if (!checkCourseId(req.params.courseId, res)) return;
    const removed = removeFromWishlist(appDb, req.user.id, req.params.courseId);
    const summary = getWishlistSummary(courseDb, appDb, req.user.id);
    res.json({ removed, ...summary });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
