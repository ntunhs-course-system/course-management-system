/**
 * 後端入口：npm start（或開發用 npm run dev，修改程式會自動重啟）
 *   1. 讀取 backend/.env（沒有也能啟動，全部使用預設值）
 *   2. 第一次啟動、帳號表是空的時候，自動建立示範帳號
 *   3. 啟動 HTTP 伺服器，同時提供前端網頁與 /api
 */
const path = require('node:path');

// Node 內建的 .env 讀取（20.12 以上），檔案不存在就略過
try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch {
  // 沒有 .env：使用預設值
}

const { createApp } = require('./app');
const { seedDemoUsers } = require('./seed');

const PORT = Number(process.env.PORT) || 3000;

seedDemoUsers()
  .then(() => {
    createApp().listen(PORT, () => {
      console.log(`後端已啟動：http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('啟動失敗：', err);
    process.exit(1);
  });
