const express = require('express');
const { courseDb, appDb } = require('../db');
const { sendError } = require('../utils/errors');
const {
  adminCreateCourse,
  adminUpdateCourse,
  adminDeleteCourse,
} = require('../../database/admin-courses');

// 新增、修改、刪除都交給資料組的 database/admin-courses.js，
// 它會把異動記在 app.db，build_db.py 重建 courses.db 之後才會再套回去。
// 欄位格式（必填、整數、上課時間、教室）由它檢查，丟出的錯誤在 app.js 轉成統一格式。
const router = express.Router();

const COURSE_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
// 資料組模組沒有限制文字長度，這裡先擋，避免塞進超長資料
const LONG_TEXT_FIELDS = new Set(['summary', 'restriction']);
const MAX_TEXT_LENGTH = 200;
const MAX_LONG_TEXT_LENGTH = 2000;
const MAX_PERIOD = 14; // 目前 courses.db 裡最大的節次

function checkBody(req, res) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendError(res, 400, 'VALIDATION_ERROR', '請用 JSON 物件傳送課程欄位');
    return false;
  }
  for (const [field, value] of Object.entries(body)) {
    if (typeof value !== 'string') continue;
    // 資料組模組沒有限制節次上限（「二 99」也會過），這裡先擋
    if (field === 'time_text' && (value.match(/\d+/g) || []).some((n) => Number(n) > MAX_PERIOD)) {
      sendError(res, 400, 'VALIDATION_ERROR', `節次最多到第 ${MAX_PERIOD} 節`);
      return false;
    }
    const max = LONG_TEXT_FIELDS.has(field) ? MAX_LONG_TEXT_LENGTH : MAX_TEXT_LENGTH;
    if ([...value].length > max) {
      sendError(res, 400, 'VALIDATION_ERROR', `${field} 最多 ${max} 個字`);
      return false;
    }
  }
  return true;
}

function checkId(req, res) {
  if (!COURSE_ID_RE.test(req.params.id)) {
    sendError(res, 400, 'VALIDATION_ERROR', '課程 id 格式錯誤');
    return false;
  }
  return true;
}

router.post('/', (req, res) => {
  if (!checkBody(req, res)) return;
  const course = adminCreateCourse(courseDb, appDb, req.body, req.user.id);
  res.status(201).json(course);
});

router.patch('/:id', (req, res) => {
  if (!checkId(req, res) || !checkBody(req, res)) return;
  const course = adminUpdateCourse(courseDb, appDb, req.params.id, req.body, req.user.id);
  res.json(course);
});

router.delete('/:id', (req, res) => {
  if (!checkId(req, res)) return;
  res.json(adminDeleteCourse(courseDb, appDb, req.params.id, req.user.id));
});

module.exports = router;
