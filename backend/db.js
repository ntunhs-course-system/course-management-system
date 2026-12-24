/**
 * 資料庫連線（整個後端共用同一組連線）
 *
 *   appDb    ：backend/data/app.db（帳號、登入狀態、預選清單、管理者異動），不存在會自動建立
 *   courseDb ：課程資料庫，每次啟動由 database/courses.json 在記憶體中重建
 *
 * 可用環境變數 APP_DB_PATH 指定 app.db 位置（相對於 backend 資料夾）。
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { APP_SCHEMA, USER_COLUMN_MIGRATIONS } = require('../database/schema');
const { buildCourseDb } = require('../database/build');

/** 開啟 app.db：建立缺少的資料表、補上舊版缺少的欄位（不會刪除既有資料） */
function openAppDb(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
  db.exec(APP_SCHEMA);

  const existing = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  for (const [column, type] of Object.entries(USER_COLUMN_MIGRATIONS)) {
    if (!existing.has(column)) db.exec(`ALTER TABLE users ADD COLUMN ${column} ${type}`);
  }
  return db;
}

const appDbPath = path.resolve(__dirname, process.env.APP_DB_PATH || 'data/app.db');
const appDb = openAppDb(appDbPath);
const { db: courseDb } = buildCourseDb(appDb);

module.exports = { appDb, courseDb };
