# 北護多課程整合與預選課模擬系統

前端（HTML/CSS/JS）+ 後端（Node.js Express）+ SQLite 資料庫，已串接完成。

## 目錄結構

```
course-management-system/
├── backend/                 # Express API 伺服器
│   ├── server.js            # 入口
│   ├── app.js               # 路由與中介層組裝（含靜態前端）
│   ├── db.js                # 開啟 courses.db / app.db
│   ├── routes/              # auth, courses, rooms, wishlist, admin-*
│   ├── middleware/auth.js
│   ├── data/app.db          # 帳號、預選、管理者異動（執行後產生）
│   └── .env                 # 本機設定（勿提交密鑰到公開 repo）
├── database/                # 課程資料與 JS 查詢模組
│   ├── courses.db           # 課程主資料
│   ├── wishlist.js          # 預選清單邏輯
│   └── init_app_db.py / build_db.py
├── frontend/                # 靜態前端（由後端一併提供）
│   ├── index.html           # 登入
│   ├── student.html
│   ├── admin.html
│   └── js/api.js, script.js
└── docs/API.md              # 後端 API 說明
```

## 環境需求

- Node.js **22.13 以上**（使用內建 `node:sqlite`）
- Python 3（初始化 app.db）

## 第一次啟動

在專案根目錄執行：

```bash
# 1. 建立使用者資料庫資料表
python3 database/init_app_db.py

# 2. 安裝後端依賴
cd backend
npm install

# 3. 建立 .env
#    cp .env.example .env，填 SESSION_SECRET（32 字以上）、ADMIN_PASSWORD、STUDENT_PASSWORD

# 4. 建立測試帳號
npm run seed:users

# 5. 啟動
npm run dev
```

瀏覽器開啟：**http://localhost:3000**

> 請務必用後端網址開啟，不要直接用檔案總管開 HTML（否則 cookie 與 `/api` 都會失敗）。

## 測試帳號

帳號和密碼寫在 `backend/.env`（`ADMIN_USERNAME`、`ADMIN_PASSWORD`、`STUDENT_USERNAME`、`STUDENT_PASSWORD`），執行 `npm run seed:users` 後建立。`.env` 不上傳 GitHub，密碼請向 PM 索取或自己設定（至少 8 個字）。

## 主要功能對應 API

| 功能 | API |
|------|-----|
| 登入 / 登出 / 我是誰 | `POST /api/auth/login`、`logout`、`GET /api/auth/me` |
| 變更密碼 | `PUT /api/auth/password` |
| 查課程 | `GET /api/courses?semester=115-1&...` |
| 預選清單 | `GET/POST/DELETE /api/wishlist` |
| 教室 | `GET /api/rooms?...` |
| 管理者帳號 | `/api/admin/users` |
| 管理者課程 | `/api/admin/courses` |

詳細欄位與錯誤碼見 [docs/API.md](docs/API.md)。

## 前端注意事項

- `frontend/js/api.js`：唯一對後端發請求的地方（一律 `credentials: 'include'`）。
- `frontend/js/script.js`：頁面互動，已不再使用 localStorage 模擬課程資料。
- 驗證碼僅前端 UX；真正帳密驗證與鎖定在後端。

## 常見問題

1. **登入一直「無法連線伺服器」**  
   確認 `npm run dev` 有在跑，並用 `http://localhost:3000` 開啟。

2. **SESSION_SECRET 錯誤**  
   `.env` 裡的 `SESSION_SECRET` 至少 32 個字元。

3. **重建課程資料**  
   在專案根目錄執行 `python3 database/build_db.py`（會保留 app.db 裡管理者的異動與預選）。
