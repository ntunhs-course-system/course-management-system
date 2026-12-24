'use strict';
/**
 * 資料表結構（兩個資料庫）
 *
 * courses 資料庫（課程主資料）：
 *   每次後端啟動時，由 courses.json / course_timeslots.json 在記憶體中重建（見 build.js），
 *   所以不需要、也不會留下 courses.db 檔案。想用 DB Browser 查看時，執行 `npm run db:export`。
 *
 * app.db（使用者資料，存在 backend/data/app.db）：
 *   帳號、登入狀態、預選清單，以及管理者對課程做過的新增 / 修改 / 刪除紀錄。
 *   這些資料不能被重建清掉，所以獨立成一個檔案。
 */

// ---------- 課程主資料 ----------
const COURSE_SCHEMA = `
CREATE TABLE courses (
    id           TEXT PRIMARY KEY,          -- 系統序號（唯一識別碼）；管理者新增的課為 A00001 格式
    course_no    TEXT,                      -- 課號（學校的科目代號，4 碼，例如 1855；不同班級可能相同）
    name         TEXT NOT NULL,             -- 課程名稱
    name_en      TEXT,                      -- 英文名稱
    semester     TEXT NOT NULL,             -- 學期，例如 115-1
    department   TEXT NOT NULL,             -- 開課系所
    division     TEXT,                      -- 部別（日間部 / 進修部(夜間部)）
    grade        INTEGER,                   -- 年級
    class_name   TEXT,                      -- 開課班級
    teachers     TEXT,                      -- 授課教師（多位以「、」分隔）
    credits      INTEGER NOT NULL CHECK (credits >= 0),
    category     TEXT NOT NULL,             -- 課別：專業必修(系所)、專業選修(系所)、通識必修(通識)、通識選修(通識)
    -- 必修／選修：由課別自動算出（不需要另外維護），學分統計用
    course_type  TEXT GENERATED ALWAYS AS (CASE WHEN category LIKE '%必修%' THEN '必修' ELSE '選修' END) VIRTUAL,
    weeks        TEXT NOT NULL DEFAULT '全18週',  -- 上課週次（顯示用）
    weeks_mask   INTEGER NOT NULL DEFAULT 262143, -- 上課週次的位元遮罩（第 1 週 = 第 0 位），衝堂判斷用
    time_text    TEXT,                      -- 上課時間（顯示用，例如「二 3-4、四 1,6-7」）
    classroom    TEXT,                      -- 教室（多間以「、」分隔）
    enrolled     INTEGER,                   -- 修課人數
    summary      TEXT,                      -- 課程摘要
    restriction  TEXT                       -- 課表備註／修課限制
);

-- 一門課可以有多個上課時段（例如週一 1-4 節、週二 1-4 節就是兩筆）
CREATE TABLE course_timeslots (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id     TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    weekday       INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),   -- 1=一 … 7=日
    start_period  INTEGER NOT NULL,
    end_period    INTEGER NOT NULL,
    CHECK (start_period BETWEEN 1 AND end_period)
);

CREATE INDEX idx_courses_sem_dept ON courses (semester, department);
CREATE INDEX idx_timeslots_course ON course_timeslots (course_id);
CREATE INDEX idx_timeslots_day    ON course_timeslots (weekday, start_period, end_period);
`;

// ---------- app.db：使用者資料（只建立不存在的表，不會清掉資料） ----------
const APP_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    username              TEXT NOT NULL UNIQUE,
    password_hash         TEXT NOT NULL,                 -- bcrypt 雜湊，不存原本的密碼
    role                  TEXT NOT NULL CHECK (role IN ('student', 'admin')),
    is_active             INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    must_change_password  INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
    display_name          TEXT,                          -- 姓名
    department            TEXT,                          -- 系所／單位
    email                 TEXT,                          -- 電子郵件
    created_at            TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    last_login_at         TEXT                           -- 最後登入時間
);

CREATE TABLE IF NOT EXISTS wishlist (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    course_id   TEXT NOT NULL,                           -- 課程資料庫的 courses.id（跨資料庫，無法設外鍵）
    added_at    TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE (user_id, course_id)
);
CREATE INDEX IF NOT EXISTS idx_wishlist_user ON wishlist (user_id);

-- 管理者修改過的課程欄位；重建課程資料時依序套回去（同一門課同一欄位只留最新一筆）
CREATE TABLE IF NOT EXISTS course_overrides (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id   TEXT NOT NULL,
    field_name  TEXT NOT NULL,
    new_value   TEXT,                                    -- 一律存文字，套用時再轉型；NULL = 清空
    updated_by  INTEGER REFERENCES users (id) ON DELETE SET NULL,
    updated_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE (course_id, field_name)
);

-- 管理者新增的課程；重建課程資料時加回去
CREATE TABLE IF NOT EXISTS added_courses (
    seq         INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id   TEXT NOT NULL UNIQUE,                    -- A00001 格式
    data        TEXT NOT NULL,                           -- 課程欄位（JSON 文字）
    created_by  INTEGER REFERENCES users (id) ON DELETE SET NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- 管理者刪除的來源課程；重建課程資料時再刪一次，避免從 JSON 復活
CREATE TABLE IF NOT EXISTS deleted_courses (
    course_id   TEXT PRIMARY KEY,
    deleted_by  INTEGER REFERENCES users (id) ON DELETE SET NULL,
    deleted_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- 舊版 Python 建庫留下的教室對照表，現在改由程式直接推算，不再需要
DROP TABLE IF EXISTS classrooms;
DROP TABLE IF EXISTS buildings;
`;

// 舊版 app.db 的 users 表缺少的欄位：啟動時自動補上（ALTER TABLE ADD COLUMN）
const USER_COLUMN_MIGRATIONS = {
  display_name: 'TEXT',
  department: 'TEXT',
  email: 'TEXT',
  last_login_at: 'TEXT',
};

module.exports = { COURSE_SCHEMA, APP_SCHEMA, USER_COLUMN_MIGRATIONS };
