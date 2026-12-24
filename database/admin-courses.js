'use strict';
/**
 * 管理者新增 / 修改 / 刪除 / 匯入課程
 *
 * 每個操作都同時：
 *   1. 改課程資料庫（畫面上立刻看得到）
 *   2. 記在 app.db（added_courses / course_overrides / deleted_courses），
 *      下次後端啟動重建課程資料時會自動套回去，所以修改不會消失
 */
const { randomUUID } = require('node:crypto');
const {
  EDITABLE_FIELDS, assertAdmin, assertCourseExists, normalizeFieldValue,
  getCourse, insertCourse, updateCourseField, runInBothDatabases,
} = require('./course-utils');
const { ValidationError } = require('./errors');

const FIELD_NAMES = Object.keys(EDITABLE_FIELDS);
const MAX_IMPORT_ROWS = 2000;

/** 檢查整門課的欄位（新增用）：未知欄位、必填欄位、格式都會檢查 */
function normalizeNewCourse(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ValidationError('課程資料必須是物件');
  const unknown = Object.keys(data).filter((f) => !Object.hasOwn(EDITABLE_FIELDS, f));
  if (unknown.length) throw new ValidationError(`不能設定的欄位：${unknown.join(', ')}`);
  const cleaned = {};
  for (const field of FIELD_NAMES) cleaned[field] = normalizeFieldValue(field, data[field]);
  return cleaned;
}

/** 寫入一門新課，回傳新的課程 id（A00001 格式）。必須在交易中呼叫。 */
function createOne(courseDb, appDb, cleaned, adminId) {
  // 先用暫時 id 插入取得流水號，再改成正式 id，確保不會重複
  const added = appDb.prepare('INSERT INTO added_courses (course_id, data, created_by) VALUES (?, ?, ?)')
    .run(`pending-${randomUUID()}`, JSON.stringify(cleaned), adminId);
  const seq = Number(added.lastInsertRowid);
  const courseId = `A${String(seq).padStart(5, '0')}`;
  appDb.prepare('UPDATE added_courses SET course_id = ? WHERE seq = ?').run(courseId, seq);
  insertCourse(courseDb, courseId, cleaned);
  return courseId;
}

/** 新增課程，回傳新課程完整資料 */
function adminCreateCourse(courseDb, appDb, data, adminUserId) {
  const admin = assertAdmin(appDb, adminUserId);
  const cleaned = normalizeNewCourse(data);
  const courseId = runInBothDatabases(courseDb, appDb, () => createOne(courseDb, appDb, cleaned, admin.id));
  return getCourse(courseDb, courseId);
}

/** 修改課程（只傳要改的欄位），回傳修改後的完整資料 */
function adminUpdateCourse(courseDb, appDb, courseId, changes, adminUserId) {
  const admin = assertAdmin(appDb, adminUserId);
  const id = assertCourseExists(courseDb, courseId);
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new ValidationError('修改內容必須是物件');
  const fields = Object.keys(changes);
  if (fields.length === 0) throw new ValidationError('至少需要提供一個修改欄位');
  const cleaned = {};
  for (const field of fields) cleaned[field] = normalizeFieldValue(field, changes[field]);

  const saveOverride = appDb.prepare(
    `INSERT INTO course_overrides (course_id, field_name, new_value, updated_by) VALUES (?, ?, ?, ?)
     ON CONFLICT (course_id, field_name) DO UPDATE SET
       new_value = excluded.new_value, updated_by = excluded.updated_by,
       updated_at = datetime('now', 'localtime')`,
  );
  runInBothDatabases(courseDb, appDb, () => {
    for (const [field, value] of Object.entries(cleaned)) {
      updateCourseField(courseDb, id, field, value);
      saveOverride.run(id, field, value === null ? null : String(value), admin.id);
    }
  });
  return getCourse(courseDb, id);
}

/** 刪除課程：同時從所有學生的預選清單移除，並記下來避免重建時復活 */
function adminDeleteCourse(courseDb, appDb, courseId, adminUserId) {
  const admin = assertAdmin(appDb, adminUserId);
  const id = assertCourseExists(courseDb, courseId);
  const removed = runInBothDatabases(courseDb, appDb, () => {
    courseDb.prepare('DELETE FROM courses WHERE id = ?').run(id);
    const wishlistRemoved = appDb.prepare('DELETE FROM wishlist WHERE course_id = ?').run(id).changes;
    appDb.prepare('DELETE FROM course_overrides WHERE course_id = ?').run(id);
    // 管理者自己新增的課：直接刪掉新增紀錄；來源資料的課：記到 deleted_courses
    const wasAdded = appDb.prepare('DELETE FROM added_courses WHERE course_id = ?').run(id).changes;
    if (!wasAdded) {
      appDb.prepare('INSERT OR REPLACE INTO deleted_courses (course_id, deleted_by) VALUES (?, ?)').run(id, admin.id);
    }
    return wishlistRemoved;
  });
  return { deleted: id, removed_from_wishlists: removed };
}

/**
 * 批次匯入課程（CSV 由前端解析成物件陣列後送來）。
 *   rows：[{ name, department, credits, ... }]，欄位同新增課程
 *   dryRun = true：只檢查不寫入（前端「預覽並檢查」用）
 * 格式錯誤的列會略過，回傳 { total, valid, imported, errors: [{ row, message }] }
 */
function adminImportCourses(courseDb, appDb, rows, adminUserId, { dryRun = false } = {}) {
  const admin = assertAdmin(appDb, adminUserId);
  if (!Array.isArray(rows) || rows.length === 0) throw new ValidationError('沒有可匯入的資料');
  if (rows.length > MAX_IMPORT_ROWS) throw new ValidationError(`一次最多匯入 ${MAX_IMPORT_ROWS} 筆`);

  const valid = [];
  const errors = [];
  rows.forEach((data, index) => {
    try {
      valid.push(normalizeNewCourse(data));
    } catch (error) {
      errors.push({ row: index + 1, message: error.message });
    }
  });

  let imported = 0;
  if (!dryRun && valid.length) {
    runInBothDatabases(courseDb, appDb, () => {
      for (const cleaned of valid) createOne(courseDb, appDb, cleaned, admin.id);
    });
    imported = valid.length;
  }
  return { total: rows.length, valid: valid.length, imported, errors };
}

module.exports = {
  adminCreateCourse,
  adminUpdateCourse,
  adminDeleteCourse,
  adminImportCourses,
};
