const express = require('express');
const { appDb } = require('../db');
const { sendError } = require('../utils/errors');
// 資料組的模組：查詢邏輯以他們的為準，後端只負責參數檢查和回傳格式
const classrooms = require('../../database/classrooms');

const router = express.Router();

const MAX_ROOMS = 10;
const MAX_CODE_LENGTH = 20;
// 和資料組 parseClassrooms 一樣的分隔符號：F414、I303
const ROOM_SPLIT_RE = /[、,，;；/]+/u;

function isValidCode(code) {
  // eslint-disable-next-line no-control-regex
  return code.length <= MAX_CODE_LENGTH && !/[\u0000-\u001f\u007f]/.test(code);
}

// 地圖上所有大樓
router.get('/buildings', (req, res) => {
  res.json(classrooms.listBuildings(appDb));
});

// 一次查多間：?codes=F414、I303（可以直接把課程的 classroom 欄位丟進來）
// 查不到的教室也會回傳，has_location = false，前端只顯示文字、不標地圖
router.get('/', (req, res) => {
  if (typeof req.query.codes !== 'string' || req.query.codes.trim() === '') {
    return sendError(res, 400, 'VALIDATION_ERROR', '請提供 codes，例如 ?codes=F414、I303');
  }
  const codes = req.query.codes.split(ROOM_SPLIT_RE).map((s) => s.trim()).filter(Boolean);
  const unique = [...new Set(codes)];
  if (unique.length === 0 || unique.length > MAX_ROOMS) {
    return sendError(res, 400, 'VALIDATION_ERROR', `一次可以查 1～${MAX_ROOMS} 間教室`);
  }
  if (!unique.every(isValidCode)) {
    return sendError(res, 400, 'VALIDATION_ERROR', '教室代號格式錯誤');
  }
  res.json({ items: classrooms.getClassroomInfo(appDb, unique.join('、')) });
});

// 單一教室
router.get('/:code', (req, res) => {
  const code = req.params.code.trim();
  if (!code || !isValidCode(code) || ROOM_SPLIT_RE.test(code)) {
    return sendError(res, 400, 'VALIDATION_ERROR', '教室代號格式錯誤');
  }
  const [room] = classrooms.getClassroomInfo(appDb, code);
  if (room.room_type === null) return sendError(res, 404, 'NOT_FOUND', '找不到這間教室');
  res.json(room);
});

module.exports = router;
