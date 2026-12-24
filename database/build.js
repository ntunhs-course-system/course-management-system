'use strict';
/**
 * 建立課程資料庫
 *
 * 後端每次啟動時呼叫 buildCourseDb()：
 *   1. 在記憶體中建立課程資料庫，匯入 courses.json 與 course_timeslots.json
 *   2. 把管理者在網站上做過的事（記在 app.db）依序套回去：
 *        新增的課（added_courses）→ 刪除的課（deleted_courses）→ 修改的欄位（course_overrides）
 *   這樣更新 JSON 之後只要重開後端即可，管理者的修改也不會消失。
 *
 * 想用 DB Browser for SQLite 查看時，執行 `npm run db:export` 會輸出一份 database/courses.db
 * （後端本身不會讀這個檔案）。
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { COURSE_SCHEMA } = require('./schema');
const {
  EDITABLE_FIELDS, parseTimeText, parseWeeks, insertCourse, normalizeFieldValue, updateCourseField,
} = require('./course-utils');

const COURSES_JSON = path.join(__dirname, 'courses.json');
const TIMESLOTS_JSON = path.join(__dirname, 'course_timeslots.json');

// courses.json 的中文欄位 → courses 表的欄位
const JSON_FIELD_MAP = {
  系統序號: 'id',
  課號: 'course_no',
  課程名稱: 'name',
  英文名稱: 'name_en',
  學期: 'semester',
  開課系所: 'department',
  部別: 'division',
  年級: 'grade',
  開課班級: 'class_name',
  授課教師: 'teachers',
  學分: 'credits',
  課別: 'category',
  上課週次: 'weeks',
  上課時間: 'time_text',
  教室: 'classroom',
  修課人數: 'enrolled',
  課程摘要: 'summary',
  修課限制: 'restriction',
};

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** 匯入兩份 JSON，並檢查每門課的「上課時間」文字與時段資料是否一致 */
function importJson(db) {
  const courses = readJson(COURSES_JSON);
  const timeslots = readJson(TIMESLOTS_JSON);
  const columns = [...Object.values(JSON_FIELD_MAP), 'weeks_mask'];
  const insertCourseRow = db.prepare(
    `INSERT INTO courses (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
  );
  const insertSlot = db.prepare(
    'INSERT INTO course_timeslots (course_id, weekday, start_period, end_period) VALUES (?, ?, ?, ?)',
  );

  db.exec('BEGIN');
  try {
    for (const c of courses) {
      const values = Object.keys(JSON_FIELD_MAP).map((key) => (c[key] === '' ? null : c[key] ?? null));
      insertCourseRow.run(...values, parseWeeks(c.上課週次));
    }
    for (const t of timeslots) insertSlot.run(t.系統序號, t.星期, t.起始節次, t.結束節次);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  // 一致性檢查：只警告，不中斷
  const slotsOf = new Map();
  for (const t of timeslots) {
    if (!slotsOf.has(t.系統序號)) slotsOf.set(t.系統序號, []);
    slotsOf.get(t.系統序號).push(`${t.星期}-${t.起始節次}-${t.結束節次}`);
  }
  const mismatched = courses.filter((c) => {
    const expected = parseTimeText(c.上課時間 || '').map((s) => s.join('-')).sort().join(',');
    return expected !== (slotsOf.get(c.系統序號) || []).sort().join(',');
  });
  if (mismatched.length) {
    console.warn(`[課程資料] ${mismatched.length} 門課的上課時間與時段資料不一致：`,
      mismatched.slice(0, 5).map((c) => c.系統序號).join(', '));
  }
  return { courses: courses.length, timeslots: timeslots.length };
}

/** 把 app.db 記錄的管理者異動套回課程資料庫；套用失敗的紀錄只警告並略過，不刪除 */
function replayAdminChanges(db, appDb) {
  const problems = [];
  const exists = db.prepare('SELECT 1 FROM courses WHERE id = ?');

  // 1. 管理者新增的課
  for (const row of appDb.prepare('SELECT course_id, data FROM added_courses ORDER BY seq').all()) {
    try {
      const data = JSON.parse(row.data);
      // 舊版用「必選修」，現在改用「課別」：舊紀錄沒有課別時依必選修換算
      if (!data.category && data.course_type) data.category = data.course_type === '必修' ? '專業必修(系所)' : '專業選修(系所)';
      const cleaned = {};
      for (const field of Object.keys(EDITABLE_FIELDS)) cleaned[field] = normalizeFieldValue(field, data[field]);
      insertCourse(db, row.course_id, cleaned);
    } catch (error) {
      problems.push(`新增的課程 ${row.course_id} 無法加回：${error.message}`);
    }
  }

  // 2. 管理者刪除的課
  const del = db.prepare('DELETE FROM courses WHERE id = ?');
  for (const row of appDb.prepare('SELECT course_id FROM deleted_courses').all()) del.run(row.course_id);

  // 3. 管理者修改的欄位
  for (const row of appDb.prepare('SELECT course_id, field_name, new_value FROM course_overrides ORDER BY id').all()) {
    if (row.field_name === 'course_type') continue; // 舊版欄位，現在由課別自動算出
    if (!exists.get(row.course_id)) {
      problems.push(`課程 ${row.course_id} 已不存在，略過它的修改（${row.field_name}）`);
      continue;
    }
    try {
      updateCourseField(db, row.course_id, row.field_name, normalizeFieldValue(row.field_name, row.new_value));
    } catch (error) {
      problems.push(`課程 ${row.course_id} 的 ${row.field_name} 修改無法套用：${error.message}`);
    }
  }
  return problems;
}

/**
 * 在記憶體中建立課程資料庫並回傳 { db, counts, problems }。
 *   appDb：已開啟的 app.db 連線（用來讀管理者異動）
 */
function buildCourseDb(appDb) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(COURSE_SCHEMA);
  const counts = importJson(db);
  const problems = replayAdminChanges(db, appDb);
  for (const p of problems) console.warn(`[課程資料] ${p}`);
  return { db, counts, problems };
}

module.exports = { buildCourseDb };
