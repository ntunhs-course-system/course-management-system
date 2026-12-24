/**
 * 課程查詢 API（掛在 /api/courses，需要登入）
 *   GET /filters?semester=   查詢條件下拉選單的選項
 *   GET /?semester=...       條件查詢（分頁，條件可多選）
 *   GET /compare?ids=A,B,C   課程比較（一次 1～3 門）
 *   GET /:id                 單一課程完整資料
 *
 * 每門課都會附上三個跟「目前登入者」有關的欄位，前端不用再自己算：
 *   in_wishlist：是否已在預選清單   conflict：是否與預選清單裡的其他課衝堂   cancelled：是否停開
 */
const express = require('express');
const { courseDb, appDb } = require('../db');
const { getCourse, MAX_PERIOD } = require('../../database/course-utils');
const { getWishlistIds, findConflicts } = require('../../database/wishlist');
const { sendError } = require('../utils/errors');
const { COURSE_ID_RE, str, list, intList, likePattern, pagination } = require('../utils/validate');

const router = express.Router();
const MAX_COMPARE = 3;

/** 幫課程加上 in_wishlist / conflict / cancelled 三個欄位 */
function decorate(courses, userId) {
  const wishlist = getWishlistIds(appDb, userId);
  const inWishlist = new Set(wishlist);
  const conflictIds = new Set(
    findConflicts(courseDb, courses.map((c) => c.id), wishlist).map((c) => c.course_a),
  );
  return courses.map((c) => ({
    ...c,
    in_wishlist: inWishlist.has(c.id),
    conflict: conflictIds.has(c.id),
    cancelled: Boolean(c.restriction && c.restriction.includes('停開')),
  }));
}

// ---------- 下拉選單選項 ----------
const listSemesters = courseDb.prepare('SELECT DISTINCT semester FROM courses ORDER BY semester DESC');
const distinctOf = (column) => courseDb.prepare(
  `SELECT DISTINCT ${column} AS v FROM courses WHERE semester = ? AND ${column} IS NOT NULL ORDER BY ${column}`,
);
const listDepartments = distinctOf('department');
const listDivisions = distinctOf('division');
const listCategories = distinctOf('category');
const listGrades = distinctOf('grade');

router.get('/filters', (req, res) => {
  const semesters = listSemesters.all().map((r) => r.semester);
  const semester = str(req.query.semester) || semesters[0] || '';
  const values = (stmt) => stmt.all(semester).map((r) => r.v);
  res.json({
    semesters,
    semester,
    departments: values(listDepartments),
    divisions: values(listDivisions),
    categories: values(listCategories),
    grades: values(listGrades),
    max_period: MAX_PERIOD,
  });
});

// ---------- 條件查詢 ----------
// 系所、年級、課別、部別、星期、節次都可以多選（逗號分隔）：
// 同一個條件內是「或」，不同條件之間是「且」
router.get('/', (req, res) => {
  const q = req.query;
  const semester = str(q.semester);
  const grades = intList(q.grade, { min: 1, max: 7 });
  const weekdays = intList(q.weekday, { min: 1, max: 7 });
  const periods = intList(q.period, { min: 1, max: MAX_PERIOD });
  const paging = pagination(q, { defaultSize: 10, maxSize: 100 });

  // 一定要指定學期，不然不同學期的課會混在一起
  if (!semester) return sendError(res, 400, 'VALIDATION_ERROR', '請指定學期 semester，例如 ?semester=115-1');
  if (!grades || !weekdays || !periods || !paging) {
    return sendError(res, 400, 'VALIDATION_ERROR', '查詢參數格式錯誤');
  }

  // 依有給的條件組出 WHERE（一律用 ? 帶參數，避免 SQL injection）
  const where = ['c.semester = ?'];
  const params = [semester];
  const marks = (values) => values.map(() => '?').join(', ');
  /** 多選條件：column IN (?, ?, ...) */
  const addIn = (column, values) => {
    if (!values.length) return;
    where.push(`${column} IN (${marks(values)})`);
    params.push(...values);
  };
  addIn('c.department', list(q.department));
  addIn('c.division', list(q.division));
  addIn('c.category', list(q.category));
  addIn('c.grade', grades);
  // 星期、節次：到時段表找「選的那幾天、那幾節有上課」的課（星期和節次要在同一個時段）
  if (weekdays.length || periods.length) {
    const cond = ['t.course_id = c.id'];
    if (weekdays.length) {
      cond.push(`t.weekday IN (${marks(weekdays)})`);
      params.push(...weekdays);
    }
    if (periods.length) {
      cond.push(`(${periods.map(() => '? BETWEEN t.start_period AND t.end_period').join(' OR ')})`);
      params.push(...periods);
    }
    where.push(`EXISTS (SELECT 1 FROM course_timeslots t WHERE ${cond.join(' AND ')})`);
  }
  // 關鍵字：比對課名（中英）、教師、課號、班級、教室
  const keyword = str(q.keyword);
  if (keyword) {
    const like = likePattern(keyword);
    const cols = ['c.name', 'c.name_en', 'c.teachers', 'c.course_no', 'c.class_name', 'c.classroom'];
    where.push(`(${cols.map((col) => `${col} LIKE ? ESCAPE '\\'`).join(' OR ')})`);
    params.push(...cols.map(() => like));
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;

  const { total } = courseDb.prepare(`SELECT COUNT(*) AS total FROM courses c ${whereSql}`).get(...params);
  // 列表不回傳課程摘要這種長文字，點進詳情再查
  const items = courseDb.prepare(
    `SELECT c.id, c.course_no, c.name, c.name_en, c.semester, c.department, c.division, c.grade,
            c.class_name, c.teachers, c.credits, c.course_type, c.category, c.weeks, c.time_text,
            c.classroom, c.enrolled, c.restriction
       FROM courses c ${whereSql}
      ORDER BY c.department, c.class_name IS NULL, c.class_name, c.course_no, c.id
      LIMIT ? OFFSET ?`,
  ).all(...params, paging.pageSize, (paging.page - 1) * paging.pageSize);

  res.json({ total, page: paging.page, page_size: paging.pageSize, items: decorate(items, req.user.id) });
});

// ---------- 課程比較 ----------
// 找不到的課放在 not_found，不會整個失敗（例如課程被管理者刪掉了）
router.get('/compare', (req, res) => {
  if (typeof req.query.ids !== 'string' || req.query.ids.trim() === '') {
    return sendError(res, 400, 'VALIDATION_ERROR', '請提供 ids，例如 ?ids=A,B,C');
  }
  const ids = [...new Set(req.query.ids.split(',').map((s) => s.trim()).filter(Boolean))];
  if (ids.length === 0 || ids.length > MAX_COMPARE) {
    return sendError(res, 400, 'VALIDATION_ERROR', `一次可以比較 1～${MAX_COMPARE} 門課`);
  }
  if (!ids.every((id) => COURSE_ID_RE.test(id))) {
    return sendError(res, 400, 'VALIDATION_ERROR', '課程 id 格式錯誤');
  }
  const found = ids.map((id) => getCourse(courseDb, id));
  res.json({
    items: decorate(found.filter(Boolean), req.user.id),
    not_found: ids.filter((id, i) => !found[i]),
  });
});

// ---------- 單一課程 ----------
router.get('/:id', (req, res) => {
  if (!COURSE_ID_RE.test(req.params.id)) return sendError(res, 400, 'VALIDATION_ERROR', '課程 id 格式錯誤');
  const course = getCourse(courseDb, req.params.id);
  if (!course) return sendError(res, 404, 'NOT_FOUND', '找不到這門課');
  res.json(decorate([course], req.user.id)[0]);
});

module.exports = router;
