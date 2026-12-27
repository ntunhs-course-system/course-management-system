'use strict';
/**
 * 課程資料共用工具：
 *   - 上課時間、上課週次、教室文字的解析與格式化
 *   - 管理者可修改欄位的白名單與驗證
 *   - 查單一課程、重寫上課時段
 *   - 跨兩個資料庫（課程 / app.db）的交易
 */
const { ValidationError, NotFoundError, AuthorizationError } = require('./errors');

// 四技學生每學期應修 9～25 學分（需求書規定）
const MIN_CREDITS = 9;
const MAX_CREDITS = 25;

// 學校一天最多 14 節、一學期 18 週
const MAX_PERIOD = 14;
const MAX_WEEK = 18;
const ALL_WEEKS_MASK = (1 << MAX_WEEK) - 1; // 262143 = 18 個 1
const ALL_WEEKS_TEXT = `全${MAX_WEEK}週`;

const DAY_NUM = Object.freeze({ 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 七: 7 });
const DAY_TEXT = Object.freeze({ 1: '一', 2: '二', 3: '三', 4: '四', 5: '五', 6: '六', 7: '日' });

// 課別（學校的四種分類）
const CATEGORIES = Object.freeze(['專業必修(系所)', '專業選修(系所)', '通識必修(通識)', '通識選修(通識)']);

// 多間教室的分隔符號（資料用「、」，也接受逗號、分號、斜線）
const ROOM_SPLIT_RE = /[、,，;；/]+/u;

/**
 * 管理者可以新增 / 修改的欄位與型態。左邊是 courses 表的欄位名。
 *   text：一般文字（maxLength 為長度上限）  int：非負整數
 *   enum：只能是 values 其中之一            time / weeks / room：有專用格式
 */
const EDITABLE_FIELDS = Object.freeze({
  course_no: { kind: 'text', maxLength: 30 },
  name: { kind: 'text', maxLength: 100, required: true },
  name_en: { kind: 'text', maxLength: 200 },
  semester: { kind: 'semester', required: true },
  department: { kind: 'text', maxLength: 50, required: true },
  division: { kind: 'enum', values: ['日間部', '進修部(夜間部)'] },
  grade: { kind: 'int', max: 7 },
  class_name: { kind: 'text', maxLength: 30 },
  teachers: { kind: 'text', maxLength: 200 },
  credits: { kind: 'int', max: 30, required: true },
  // 必修／選修由課別自動算出，所以不在可修改欄位裡
  category: { kind: 'enum', values: CATEGORIES, required: true },
  weeks: { kind: 'weeks' },
  time_text: { kind: 'time' },
  classroom: { kind: 'room' },
  enrolled: { kind: 'int', max: 1000 },
  summary: { kind: 'text', maxLength: 3000 },
  restriction: { kind: 'text', maxLength: 1000 },
});

// 中文欄位名稱，錯誤訊息與 CSV 匯入共用
const FIELD_LABELS = Object.freeze({
  course_no: '課號', name: '課程名稱', name_en: '英文名稱', semester: '學期',
  department: '開課系所', division: '部別', grade: '年級', class_name: '開課班級',
  teachers: '授課教師', credits: '學分', category: '課別',
  weeks: '上課週次', time_text: '上課時間', classroom: '教室', enrolled: '修課人數',
  summary: '課程摘要', restriction: '修課限制',
});

// ---------------------------------------------------------------------------
// 參數檢查
// ---------------------------------------------------------------------------

function normalizeUserId(value) {
  const userId = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new ValidationError('userId 必須是正整數');
  return userId;
}

function normalizeCourseId(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new ValidationError('courseId 必須是非空字串');
  return value.trim();
}

/** 使用者必須存在，回傳 { id, username, role, is_active } */
function assertUserExists(appDb, userId) {
  const id = normalizeUserId(userId);
  const row = appDb.prepare('SELECT id, username, role, is_active FROM users WHERE id = ?').get(id);
  if (!row) throw new NotFoundError(`找不到使用者：${id}`);
  return row;
}

/** 必須是啟用中的管理者 */
function assertAdmin(appDb, adminUserId) {
  if (adminUserId === undefined || adminUserId === null) {
    throw new AuthorizationError('管理者操作必須提供登入者的 userId');
  }
  const user = assertUserExists(appDb, adminUserId);
  if (user.is_active !== 1 || user.role !== 'admin') {
    throw new AuthorizationError('此帳號沒有管理者權限或已停用');
  }
  return user;
}

/** 課程必須存在，回傳整理過的 id */
function assertCourseExists(courseDb, courseId) {
  const id = normalizeCourseId(courseId);
  if (!courseDb.prepare('SELECT 1 FROM courses WHERE id = ?').get(id)) {
    throw new NotFoundError(`找不到課程：${id}`);
  }
  return id;
}

// ---------------------------------------------------------------------------
// 教室：'F414、I303' -> ['F414', 'I303']（重複的只留一個）
// ---------------------------------------------------------------------------
function parseClassrooms(text) {
  if (text === null || text === undefined || text === '') return [];
  if (typeof text !== 'string') throw new ValidationError('classroom 必須是字串');
  const rooms = [];
  for (const part of text.split(ROOM_SPLIT_RE)) {
    const code = part.trim();
    if (code && !rooms.includes(code)) rooms.push(code);
  }
  return rooms;
}

// ---------------------------------------------------------------------------
// 上課時間：'二 3-4、四 1,6-7' <-> [[2,3,4], [4,1,1], [4,6,7]]
// ---------------------------------------------------------------------------
function parseTimeText(text) {
  if (text === null || text === undefined || String(text).trim() === '') return [];
  if (typeof text !== 'string') throw new ValidationError('time_text 必須是字串');

  const slots = [];
  for (const part of text.split('、')) {
    const value = part.trim();
    const weekday = DAY_NUM[value[0]];
    const timeText = value.slice(1).trim();

    // 先確認星期，再驗證節次文字
    if (!weekday || !timeText || !/^[\d,\-\s]+$/u.test(timeText)) {
      throw new ValidationError(`看不懂的上課時間：「${part.trim()}」（正確例子：二 3-4、四 1,6-7）`);
    }

    for (const segment of timeText.replace(/\s+/g, '').split(',')) {
      if (!segment) continue;
      const m = segment.match(/^(\d+)(?:-(\d+))?$/);
      if (!m) throw new ValidationError(`節次格式錯誤：${segment}`);

      const start = Number(m[1]);
      const end = m[2] === undefined ? start : Number(m[2]);

      if (start < 1 || end < start || end > MAX_PERIOD) {
        throw new ValidationError(`節次不合理：${segment}（節次為 1～${MAX_PERIOD}）`);
      }

      slots.push([weekday, start, end]);
    }
  }

  return slots;
}

/** 時段陣列轉回顯示文字，同一天的時段合併在一起，星期依序排列 */
function formatTimeText(slots) {
  const byDay = new Map();
  for (const [weekday, start, end] of [...slots].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    if (!byDay.has(weekday)) byDay.set(weekday, []);
    byDay.get(weekday).push(start === end ? String(start) : `${start}-${end}`);
  }
  return [...byDay.entries()].map(([day, parts]) => `${DAY_TEXT[day]} ${parts.join(',')}`).join('、');
}

// ---------------------------------------------------------------------------
// 上課週次：'全18週'、'第1~9週'、'第1,3,5週'、'第1~3,11~14週' <-> 位元遮罩
// 單週、雙週上課的課程，時間重疊但週次不重疊，就不算衝堂
// ---------------------------------------------------------------------------
function parseWeeks(text) {
  const value = text === null || text === undefined ? '' : String(text).trim();
  if (value === '' || value === ALL_WEEKS_TEXT) return ALL_WEEKS_MASK;

  const match = value.match(/^第?([\d~\-,，\s]+)週?$/u);
  if (!match) throw new ValidationError(`看不懂的上課週次：「${value}」（例子：全18週、第1~9週、第1,3,5週）`);

  let mask = 0;
  for (const segment of match[1].replace(/\s+/g, '').split(/[,，]/)) {
    if (!segment) continue;
    const m = segment.match(/^(\d+)(?:[~-](\d+))?$/);
    if (!m) throw new ValidationError(`週次格式錯誤：${segment}`);
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : Number(m[2]);
    if (from < 1 || to < from || to > MAX_WEEK) {
      throw new ValidationError(`週次不合理：${segment}（週次為 1～${MAX_WEEK}）`);
    }
    for (let w = from; w <= to; w += 1) mask |= 1 << (w - 1);
  }
  if (mask === 0) throw new ValidationError('上課週次不能是空的');
  return mask;
}

/** 位元遮罩轉回顯示文字：連續的週合併成「a~b」 */
function formatWeeks(mask) {
  if (mask === ALL_WEEKS_MASK) return ALL_WEEKS_TEXT;
  const parts = [];
  for (let w = 1; w <= MAX_WEEK; w += 1) {
    if (!(mask & (1 << (w - 1)))) continue;
    let end = w;
    while (end < MAX_WEEK && mask & (1 << end)) end += 1;
    parts.push(end === w ? String(w) : `${w}~${end}`);
    w = end;
  }
  return `第${parts.join(',')}週`;
}

// ---------------------------------------------------------------------------
// 欄位驗證：把管理者輸入的值整理成可以直接寫進資料庫的值；不合法丟 ValidationError
// ---------------------------------------------------------------------------
function normalizeFieldValue(field, value) {
  const rule = EDITABLE_FIELDS[field];
  if (!rule) throw new ValidationError(`不能修改的欄位：${field}`);
  const label = FIELD_LABELS[field];

  if (typeof value === 'string') value = value.trim();
  if (value === undefined || value === null || value === '') {
    if (rule.required) throw new ValidationError(`${label}不能是空的`);
    return field === 'weeks' ? ALL_WEEKS_TEXT : null;
  }

  switch (rule.kind) {
    case 'int': {
      const n = typeof value === 'number' ? value : (/^\d+$/.test(String(value)) ? Number(value) : NaN);
      if (!Number.isSafeInteger(n) || n < 0 || n > rule.max) {
        throw new ValidationError(`${label}必須是 0～${rule.max} 的整數`);
      }
      return n;
    }
    case 'enum':
      if (!rule.values.includes(value)) {
        throw new ValidationError(`${label}只能是：${rule.values.join('、')}`);
      }
      return value;
    case 'semester':
      if (typeof value !== 'string' || !/^\d{3}-[12]$/.test(value)) {
        throw new ValidationError('學期格式錯誤（例子：115-1）');
      }
      return value;
    case 'room': {
      const rooms = parseClassrooms(value);
      if (rooms.some((r) => r.length > 20)) throw new ValidationError('教室代號太長（最多 20 字）');
      return rooms.join('、') || null;
    }
    case 'time':
      return formatTimeText(parseTimeText(value)) || null;
    case 'weeks':
      return formatWeeks(parseWeeks(value));
    default: // text
      if (typeof value !== 'string') throw new ValidationError(`${label}必須是文字`);
      if ([...value].length > rule.maxLength) throw new ValidationError(`${label}最多 ${rule.maxLength} 個字`);
      return value;
  }
}

// ---------------------------------------------------------------------------
// 課程讀寫
// ---------------------------------------------------------------------------

/** 取得單一課程完整資料（含所有上課時段），找不到回傳 null */
function getCourse(courseDb, courseId) {
  const id = normalizeCourseId(courseId);
  const row = courseDb.prepare('SELECT * FROM courses WHERE id = ?').get(id);
  if (!row) return null;
  const timeslots = courseDb.prepare(
    `SELECT weekday, start_period, end_period FROM course_timeslots
      WHERE course_id = ? ORDER BY weekday, start_period`,
  ).all(id);
  return { ...row, timeslots: timeslots.map((t) => ({ ...t })) };
}

/** 依上課時間文字重寫這門課的時段（不 commit，由呼叫端控制交易） */
function replaceTimeslots(courseDb, courseId, timeText) {
  courseDb.prepare('DELETE FROM course_timeslots WHERE course_id = ?').run(courseId);
  const insert = courseDb.prepare(
    'INSERT INTO course_timeslots (course_id, weekday, start_period, end_period) VALUES (?, ?, ?, ?)',
  );
  for (const [weekday, start, end] of parseTimeText(timeText)) insert.run(courseId, weekday, start, end);
}

/** 寫入一個欄位；改上課時間會一起重算時段，改週次會一起重算週次遮罩 */
function updateCourseField(courseDb, courseId, field, value) {
  if (!EDITABLE_FIELDS[field]) throw new ValidationError(`不能修改的欄位：${field}`);
  // field 已經過白名單檢查，才能安全放進 SQL
  courseDb.prepare(`UPDATE courses SET "${field}" = ? WHERE id = ?`).run(value, courseId);
  if (field === 'time_text') replaceTimeslots(courseDb, courseId, value);
  if (field === 'weeks') {
    courseDb.prepare('UPDATE courses SET weeks_mask = ? WHERE id = ?').run(parseWeeks(value), courseId);
  }
}

/** 新增一門課（values 必須已經過 normalizeFieldValue 整理） */
function insertCourse(courseDb, courseId, values) {
  const fields = Object.keys(EDITABLE_FIELDS);
  const weeks = values.weeks || ALL_WEEKS_TEXT;
  courseDb.prepare(
    `INSERT INTO courses (id, ${fields.join(', ')}, weeks_mask)
     VALUES (${['?', ...fields.map(() => '?'), '?'].join(', ')})`,
  ).run(courseId, ...fields.map((f) => (f === 'weeks' ? weeks : values[f] ?? null)), parseWeeks(weeks));
  replaceTimeslots(courseDb, courseId, values.time_text);
}

// ---------------------------------------------------------------------------
// 跨資料庫交易：兩個資料庫一起開始、一起提交；失敗時兩邊一起還原
// （兩個檔案無法保證百分之百同時成功：先提交 app.db，課程資料庫在記憶體中，幾乎不會失敗）
// ---------------------------------------------------------------------------
function runInBothDatabases(courseDb, appDb, work) {
  appDb.exec('BEGIN IMMEDIATE');
  try {
    courseDb.exec('BEGIN IMMEDIATE');
  } catch (error) {
    appDb.exec('ROLLBACK');
    throw error;
  }
  try {
    const result = work();
    appDb.exec('COMMIT');
    courseDb.exec('COMMIT');
    return result;
  } catch (error) {
    for (const db of [courseDb, appDb]) {
      try { db.exec('ROLLBACK'); } catch { /* 已經提交或已還原，保留原本的錯誤 */ }
    }
    throw error;
  }
}

module.exports = {
  MIN_CREDITS,
  MAX_CREDITS,
  MAX_PERIOD,
  CATEGORIES,
  EDITABLE_FIELDS,
  ROOM_SPLIT_RE,
  normalizeCourseId,
  assertUserExists,
  assertAdmin,
  assertCourseExists,
  parseClassrooms,
  parseTimeText,
  parseWeeks,
  normalizeFieldValue,
  getCourse,
  updateCourseField,
  insertCourse,
  runInBothDatabases,
};
