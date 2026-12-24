'use strict';
/**
 * 預選清單：每位使用者各自一份（app.db 的 wishlist 表，以 user_id 區分）
 * 另外提供衝堂檢查與學分計算。
 */
const {
  MIN_CREDITS, MAX_CREDITS, normalizeCourseId, assertUserExists, assertCourseExists, getCourse,
} = require('./course-utils');
const { ValidationError } = require('./errors');

/** 加入預選。回傳 true = 新加入；false = 原本就在清單裡。已停開的課不能加入。 */
function addToWishlist(courseDb, appDb, userId, courseId) {
  const user = assertUserExists(appDb, userId);
  const id = assertCourseExists(courseDb, courseId);
  if (isCancelled(courseDb, id)) throw new ValidationError('這門課已停開，無法加入預選');
  const result = appDb.prepare('INSERT OR IGNORE INTO wishlist (user_id, course_id) VALUES (?, ?)').run(user.id, id);
  return result.changes === 1;
}

/** 移除預選。回傳 true = 有移除。允許移除已經不存在的舊課程 id。 */
function removeFromWishlist(appDb, userId, courseId) {
  const user = assertUserExists(appDb, userId);
  const result = appDb.prepare('DELETE FROM wishlist WHERE user_id = ? AND course_id = ?')
    .run(user.id, normalizeCourseId(courseId));
  return result.changes === 1;
}

/** 清空預選，回傳刪除筆數 */
function clearWishlist(appDb, userId) {
  const user = assertUserExists(appDb, userId);
  return appDb.prepare('DELETE FROM wishlist WHERE user_id = ?').run(user.id).changes;
}

/** 使用者預選清單裡的課程 id（依加入順序） */
function getWishlistIds(appDb, userId) {
  return appDb.prepare('SELECT course_id FROM wishlist WHERE user_id = ? ORDER BY id')
    .all(userId).map((r) => r.course_id);
}

/** 課表備註寫著「停開」就視為停開的課 */
function isCancelled(courseDb, courseId) {
  const row = courseDb.prepare('SELECT restriction FROM courses WHERE id = ?').get(courseId);
  return Boolean(row && row.restriction && row.restriction.includes('停開'));
}

/**
 * 找出時間重疊的課程配對。
 * 衝堂條件：同一天、節次重疊，而且上課週次也有重疊（單週課與雙週課同時段不算衝堂）。
 *   courseIds：要互相比對的課程
 *   againstIds：有給的話，只找「courseIds 裡的課」與「againstIds 裡的課」之間的衝堂
 */
function findConflicts(courseDb, courseIds, againstIds = courseIds) {
  const ids = [...new Set(courseIds)];
  const others = [...new Set(againstIds)];
  if (ids.length === 0 || others.length === 0) return [];

  const marksA = ids.map(() => '?').join(', ');
  const marksB = others.map(() => '?').join(', ');
  const rows = courseDb.prepare(
    `SELECT DISTINCT a.course_id AS course_a, b.course_id AS course_b, a.weekday,
            MAX(a.start_period, b.start_period) AS from_period,
            MIN(a.end_period, b.end_period)     AS to_period
       FROM course_timeslots a
       JOIN course_timeslots b
         ON a.weekday = b.weekday
        AND a.course_id <> b.course_id
        AND a.start_period <= b.end_period
        AND b.start_period <= a.end_period
       JOIN courses ca ON ca.id = a.course_id
       JOIN courses cb ON cb.id = b.course_id
      WHERE a.course_id IN (${marksA})
        AND b.course_id IN (${marksB})
        AND (ca.weeks_mask & cb.weeks_mask) <> 0
      ORDER BY a.weekday, from_period`,
  ).all(...ids, ...others);

  // 同一對課只留一次（A-B 與 B-A 視為同一組）
  const seen = new Set();
  return rows.filter((r) => {
    const key = [r.course_a, r.course_b].sort().join('|') + `|${r.weekday}|${r.from_period}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((r) => ({ ...r }));
}

/** 必修、選修、總學分，以及總學分是否落在 9～25 學分 */
function calcCredits(courses) {
  const result = { required: 0, elective: 0, total: 0, min: MIN_CREDITS, max: MAX_CREDITS, in_range: false };
  for (const c of courses) {
    if (c.course_type === '必修') result.required += c.credits;
    else result.elective += c.credits;
  }
  result.total = result.required + result.elective;
  result.in_range = result.total >= MIN_CREDITS && result.total <= MAX_CREDITS;
  return result;
}

/**
 * 預選清單摘要：完整課程資料（多一個 has_conflict）、衝堂配對、學分統計。
 * 清單裡若有已被刪除的課程，會自動略過。
 */
function getWishlistSummary(courseDb, appDb, userId) {
  const user = assertUserExists(appDb, userId);
  const items = getWishlistIds(appDb, user.id).map((id) => getCourse(courseDb, id)).filter(Boolean);
  const ids = items.map((c) => c.id);
  const conflicts = findConflicts(courseDb, ids);
  const conflictIds = new Set(conflicts.flatMap((c) => [c.course_a, c.course_b]));
  for (const course of items) course.has_conflict = conflictIds.has(course.id);
  return { items, conflicts, credits: calcCredits(items) };
}

module.exports = {
  addToWishlist,
  removeFromWishlist,
  clearWishlist,
  getWishlistIds,
  findConflicts,
  getWishlistSummary,
};
