/**
 * 示範帳號：帳號表是空的時候（第一次啟動）自動建立一位管理者、一位學生。
 * 帳號與密碼在 .env 用 ADMIN_USERNAME / ADMIN_PASSWORD / STUDENT_USERNAME / STUDENT_PASSWORD 設定（密碼沒有預設值）。
 * 已經有任何帳號時不會做任何事，不會蓋掉別人改過的密碼。
 */
const { appDb } = require('./db');
const { hashPassword, checkNewPassword } = require('./middleware/auth');

async function seedDemoUsers() {
  const { n } = appDb.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (n > 0) return;

  // 密碼一律由環境變數（backend/.env）提供，程式碼裡不放任何預設密碼
  const accounts = [
    {
      username: process.env.ADMIN_USERNAME || 'admin',
      password: process.env.ADMIN_PASSWORD,
      role: 'admin',
      display_name: '系統管理員',
      department: '教務處課務組',
    },
    {
      username: process.env.STUDENT_USERNAME || 'student',
      password: process.env.STUDENT_PASSWORD,
      role: 'student',
      display_name: '林○安',
      department: '資訊管理系',
    },
  ];
  if (accounts.some((a) => !a.password)) {
    console.warn('[提醒] 尚未設定 ADMIN_PASSWORD 或 STUDENT_PASSWORD，未設定的帳號不會建立。請複製 .env.example 成 .env 並填入密碼後重新啟動。');
  }
  const insert = appDb.prepare(
    'INSERT INTO users (username, password_hash, role, display_name, department) VALUES (?, ?, ?, ?, ?)',
  );
  for (const a of accounts) {
    if (!a.password) continue;
    const bad = checkNewPassword(a.password);
    if (bad) throw new Error(`示範帳號 ${a.username} 的密碼不符合規定：${bad[1]}`);
    insert.run(a.username, await hashPassword(a.password), a.role, a.display_name, a.department);
    console.log(`已建立示範帳號（${a.role === 'admin' ? '管理者' : '學生'}）`);
  }
}

module.exports = { seedDemoUsers };
