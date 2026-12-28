/**
 * 管理者課程維護 API（掛在 /api/admin/courses，需要管理者）
 *   POST   /                       新增課程
 *   PATCH  /:id                    修改課程（只傳要改的欄位）
 *   DELETE /:id                    刪除課程（同時從所有學生的預選清單移除）
 *   POST   /import?dry_run=1       批次匯入；dry_run=1 只檢查不寫入
 *
 * 欄位格式（必填、整數、上課時間、週次、教室、長度）統一由 database/course-utils.js 檢查，
 * 丟出的 ValidationError 在 app.js 轉成 400 VALIDATION_ERROR。
 */
const express = require('express');
const { csrfProtection } = require('../middleware/csrf');
const { courseDb, appDb } = require('../db');
const { sendError } = require('../utils/errors');
const { COURSE_ID_RE } = require('../utils/validate');
const {
  adminCreateCourse, adminUpdateCourse, adminDeleteCourse, adminImportCourses,
} = require('../../database/admin-courses');

const router = express.Router();

/** 檢查網址上的課程 id */
function checkId(req, res, next) {
  if (!COURSE_ID_RE.test(req.params.id)) return sendError(res, 400, 'VALIDATION_ERROR', '課程 id 格式錯誤');
  next();
}

router.post('/import', csrfProtection, (req, res) => {
  const rows = req.body && req.body.rows;
  const dryRun = req.query.dry_run === '1' || req.query.dry_run === 'true';
  res.json(adminImportCourses(courseDb, appDb, rows, req.user.id, { dryRun }));
});

router.post('/', csrfProtection, (req, res) => {
  res.status(201).json(adminCreateCourse(courseDb, appDb, req.body, req.user.id));
});

router.patch('/:id', csrfProtection, checkId, (req, res) => {
  res.json(adminUpdateCourse(courseDb, appDb, req.params.id, req.body, req.user.id));
});

router.delete('/:id', csrfProtection, checkId, (req, res) => {
  res.json(adminDeleteCourse(courseDb, appDb, req.params.id, req.user.id));
});

module.exports = router;
