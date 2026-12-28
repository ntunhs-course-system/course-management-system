# 後端（Express）

API 說明請看 [docs/API.md](../docs/API.md)。

## 需求

- Node.js 22.13 以上（用到內建的 `node:sqlite`，不用另外裝資料庫或 Python）

## 第一次設定

```bash
cd backend
npm install
npm start        # http://localhost:3000
```

第一次啟動會自動建立 `data/app.db` 和示範帳號，帳號密碼見[根目錄 README](../README.md)。已經有任何帳號時不會再建立。

開發時改用 `npm run dev`，修改後端程式會自動重啟。

`.env` 可以不建立，全部都有預設值。要改設定時，把 `.env.example` 複製成 `.env` 再修改。正式部署（`NODE_ENV=production`）必須設定 `SESSION_SECRET`（至少 32 字）。

## 測試

```bash
npm test
```

測試會用暫存的資料庫，不會動到 `data/app.db`。

## 目前的限制

- **登入狀態存在 `data/app.db` 的 `sessions` 表**：有設定 `SESSION_SECRET` 時，伺服器重開後不用重新登入；沒設定時每次啟動會換一組密鑰，要重新登入。過期的每 15 分鐘自動清掉。因為是 SQLite 檔案，只適合一台伺服器。
- **次數限制存在記憶體**，伺服器重開後會歸零：
  - 同一個 IP 登入同一個帳號，15 分鐘內失敗 5 次會被擋；同一個 IP 15 分鐘內失敗 100 次會被擋。
  - 改密碼時舊密碼打錯，15 分鐘內 5 次會被擋。
- 帳號、預選、管理者的課程異動都存在 `data/app.db`，不會上傳 GitHub。課程資料每次啟動時由 `database/courses.json` 和 `database/course_timeslots.json` 重建，管理者的異動會再自動套回去。

