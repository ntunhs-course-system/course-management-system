
/**
 * 示範帳號：帳號表是空的時候（第一次啟動）自動建立一位管理者、一位學生。
 * 帳號密碼必須在 .env 設定：
 * ADMIN_USERNAME / ADMIN_PASSWORD
 * STUDENT_USERNAME / STUDENT_PASSWORD
 *
 * 已經有任何帳號時不會做任何事，
 * 不會覆蓋別人修改過的密碼。
 */

const { appDb } = require('./db');
const { hashPassword, checkNewPassword } = require('./middleware/auth');

async function seedDemoUsers() {
  // 檢查資料庫是否已有帳號
  const { n } = appDb.prepare('SELECT COUNT(*) AS n FROM users').get();

  // 已有帳號就不建立示範帳號
  if (n > 0) return;

  // 檢查環境變數是否完整
  const requiredEnv = [
    'ADMIN_USERNAME',
    'ADMIN_PASSWORD',
    'STUDENT_USERNAME',
    'STUDENT_PASSWORD',
  ];

  const missingEnv = requiredEnv.filter(
    (key) => !process.env[key] || !process.env[key].trim()
  );

  if (missingEnv.length > 0) {
    throw new Error(
      `缺少必要的環境變數：${missingEnv.join(', ')}，請檢查 .env 檔案`
    );
  }

  // 從環境變數讀取帳號密碼
  const accounts = [
    {
      username: process.env.ADMIN_USERNAME,
      password: process.env.ADMIN_PASSWORD,
      role: 'admin',
      display_name: '系統管理員',
      department: '教務處課務組',
    },
    {
      username: process.env.STUDENT_USERNAME,
      password: process.env.STUDENT_PASSWORD,
      role: 'student',
      display_name: '林○安',
      department: '資訊管理系',
    },
  ];

  // 準備新增帳號的 SQL 語法
  const insert = appDb.prepare(
    'INSERT INTO users (username, password_hash, role, display_name, department) VALUES (?, ?, ?, ?, ?)'
  );

  // 建立管理者及學生帳號
  for (const a of accounts) {
    // 檢查密碼是否符合規定
    const bad = checkNewPassword(a.password);

    if (bad) {
      throw new Error(
        `示範帳號 ${a.username} 的密碼不符合規定：${bad[1]}`
      );
    }

    // 將密碼加密後存入資料庫
    insert.run(
      a.username,
      await hashPassword(a.password),
      a.role,
      a.display_name,
      a.department
    );

    console.log(
      `已建立示範帳號（${a.role === 'admin' ? '管理者' : '學生'}）`
    );
  }
}

module.exports = { seedDemoUsers };
