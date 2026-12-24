/**
 * 教室位置 API（掛在 /api/rooms，需要登入）
 *   GET /buildings          校本部所有大樓與示意圖座標（畫地圖用）
 *   GET /?codes=F414、I303  查詢多間教室的大樓與樓層（可以直接把課程的 classroom 欄位丟進來）
 *
 * 查不到大樓的教室（例如 C303、體育教室）也會回傳，has_location = false，前端只顯示文字。
 */
const express = require('express');
const { BUILDINGS, getClassroomInfo } = require('../../database/classrooms');
const { ROOM_SPLIT_RE } = require('../../database/course-utils');
const { sendError } = require('../utils/errors');

const router = express.Router();
const MAX_ROOMS = 10;
const MAX_CODE_LENGTH = 20;

router.get('/buildings', (req, res) => {
  res.json(BUILDINGS);
});

router.get('/', (req, res) => {
  if (typeof req.query.codes !== 'string' || req.query.codes.trim() === '') {
    return sendError(res, 400, 'VALIDATION_ERROR', '請提供 codes，例如 ?codes=F414、I303');
  }
  const codes = [...new Set(req.query.codes.split(ROOM_SPLIT_RE).map((s) => s.trim()).filter(Boolean))];
  if (codes.length === 0 || codes.length > MAX_ROOMS) {
    return sendError(res, 400, 'VALIDATION_ERROR', `一次可以查 1～${MAX_ROOMS} 間教室`);
  }
  // eslint-disable-next-line no-control-regex
  if (codes.some((code) => code.length > MAX_CODE_LENGTH || /[\u0000-\u001f\u007f]/.test(code))) {
    return sendError(res, 400, 'VALIDATION_ERROR', '教室代號格式錯誤');
  }
  res.json({ items: getClassroomInfo(codes.join('、')) });
});

module.exports = router;
