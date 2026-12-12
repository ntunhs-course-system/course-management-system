# 後端（Express）

API 說明請看 [docs/API.md](../docs/API.md)。完整啟動步驟與前端說明見專案根目錄 [README.md](../README.md)。

## 需求

- Node.js 22.13 以上（用到內建的 `node:sqlite`，不用另外裝資料庫）
- Python 3（建立 app.db 的資料表）
- 課程資料庫 `database/courses.db`，由資料組用 `build_db.py` 產生

## 第一次設定

```bash
python database/init_app_db.py   # 在專案根目錄跑，建立 backend/data/app.db 的資料表
cd backend
npm install
cp .env.example .env             # 填 SESSION_SECRET 和測試帳號密碼
npm run seed:users               # 建立測試帳號，已存在的帳號不會被改
npm run dev                      # http://localhost:3000（同時提供 frontend/ 的網頁）
```

`.env` 的 `COURSE_DB_PATH`、`APP_DB_PATH` 不用填，會自動用 `database/courses.db` 和 `backend/data/app.db`。

## 測試

```bash
npm test
```

測試會用暫存的資料庫，不會動到 `data/app.db` 和 `database/courses.db`。

## 目前的限制

- **登入狀態存在 `data/app.db` 的 `sessions` 表**：伺服器重開後不用重新登入，過期的每 15 分鐘自動清掉。因為是 SQLite 檔案，只適合一台伺服器。
- **次數限制存在記憶體**，伺服器重開後會歸零：
  - 同一個帳號登入失敗 15 分鐘內 5 次會被擋，同一個 IP 15 分鐘內 100 次會被擋。
  - 改密碼時舊密碼打錯，15 分鐘內 5 次會被擋。
- 帳號、預選、管理者的課程異動都存在 `data/app.db`，不會上傳 GitHub。課程資料在 `database/courses.db`，`build_db.py` 重建時會整個覆蓋，管理者的異動會再自動套回去。
