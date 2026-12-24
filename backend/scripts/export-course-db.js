/**
 * 把課程資料庫（含管理者的異動）輸出成 database/courses.db，方便用 DB Browser for SQLite 查看。
 * 用法：npm run db:export
 * 後端不會讀取這個檔案；它只是一份快照，已加入 .gitignore。
 */
const fs = require('node:fs');
const path = require('node:path');

try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch {
  // 沒有 .env：使用預設值
}

const { courseDb, appDb } = require('../db');

const out = path.resolve(__dirname, '../../database/courses.db');
if (fs.existsSync(out)) fs.rmSync(out);
courseDb.prepare('VACUUM INTO ?').run(out);
const { n } = courseDb.prepare('SELECT COUNT(*) AS n FROM courses').get();
courseDb.close();
appDb.close();
console.log(`已輸出 ${out}（課程 ${n} 筆）`);
