# 北護課程查詢與預選課模擬系統

國立臺北護理健康大學「課程查詢系統」的改善版 DEMO（系統分析與設計課程期末專題）。

- 前端：HTML / CSS / 原生 JavaScript（淺色、深色模式；桌機版每一頁都在一個畫面內，不需要整頁捲動）
- 後端：Node.js + Express
- 資料庫：SQLite（Node.js 內建的 `node:sqlite`，不用另外安裝資料庫或 Python）

## 功能

**學生**
- 課程查詢：開課系所、年級、課別、部別、星期、節次都可以**複選**，另有學期與關鍵字（課名／教師／課號／班級／教室）
- 查詢結果直接標示「已預選」「衝堂」「停開」
- 課程詳情：課程摘要、修課限制、上課週次、教室所在大樓與樓層
- 教室位置：在學校的校本部地圖上用紅圈標出上課大樓
- 課程比較：最多 3 門並排比較，並顯示是否與預選課表衝堂
- 預選課模擬：週課表（連續節次合併成一格）、衝堂明細（單／雙週上課不算衝堂）、必修／選修／總學分與 9～25 學分提醒、列印課表
- 個人帳號：基本資料、修改電子郵件、修改密碼

**管理者**
- 課程管理：查詢、新增、編輯、刪除（刪除時一併從學生預選清單移除）
- 匯入課程：上傳 CSV → 預覽檢查 → 匯入（錯誤的列自動略過）
- 帳號管理：新增、編輯、停用／啟用、重設密碼（對方下次登入須改密碼）

## 快速開始

需要 **Node.js 22.13 以上**（`node -v` 確認）。

```bash
cd backend
cp .env.example .env      # Windows cmd：copy .env.example .env
```

用文字編輯器打開 `backend/.env`，填入 `ADMIN_PASSWORD`（管理者 `admin`）與 `STUDENT_PASSWORD`（學生 `student`）。
密碼 8 字以上，需含英文與數字。程式碼與 GitHub 上都沒有預設密碼，`.env` 不會上傳。

```bash
npm install
npm start
```

開啟瀏覽器：**http://localhost:3000**，用剛才設定的帳號與密碼登入。

第一次啟動且沒有任何帳號時，會依 `.env` 建立這兩個帳號；之後修改 `.env` 的密碼不會改掉已建立的帳號（要重置請見下方）。

> 一定要從 `http://localhost:3000` 開啟，不要直接雙擊 HTML 檔（登入 cookie 與 `/api` 都會失敗）。

### 其他指令（都在 `backend` 資料夾執行）

| 指令 | 用途 |
|---|---|
| `npm run dev` | 開發模式，修改後端程式會自動重啟 |
| `npm test` | 執行後端自動測試（52 項） |
| `npm run db:export` | 輸出 `database/courses.db`，可用 DB Browser for SQLite 查看課程資料 |

### 設定（可省略）

複製 `backend/.env.example` 成 `backend/.env` 後修改。全部都有預設值；
沒設定 `SESSION_SECRET` 時會隨機產生（重開伺服器後要重新登入），正式部署（`NODE_ENV=production`）則必須設定。

想重置所有帳號與預選資料：停止伺服器後刪除 `backend/data/` 資料夾，再重新啟動。

## 目錄結構

```
course-management-system/
├── backend/                後端（Express）
│   ├── server.js           入口：讀 .env、建立示範帳號、啟動伺服器
│   ├── app.js              組裝中介層、路由、錯誤處理，並提供前端靜態檔
│   ├── db.js               開啟 app.db、在記憶體建立課程資料庫
│   ├── seed.js             第一次啟動時建立示範帳號
│   ├── session-store.js    登入狀態存在 app.db
│   ├── middleware/auth.js  登入檢查、密碼規則
│   ├── routes/             auth、courses、rooms、wishlist、admin-users、admin-courses
│   ├── utils/              錯誤格式、參數檢查
│   ├── scripts/            export-course-db.js（npm run db:export）
│   ├── tests/              自動測試（node --test）
│   └── data/app.db         執行後自動產生（不上傳 GitHub）
├── database/               課程資料與資料庫模組（說明見 database/README.md）
├── frontend/               前端
│   ├── index.html          登入
│   ├── student.html        學生
│   ├── admin.html          管理者
│   ├── css/style.css
│   ├── images/campus-map.jpg  校本部地圖（教室位置用）
│   └── js/                 theme.js、api.js、common.js、login.js、student.js、admin.js
└── docs/API.md             後端 API 說明
```

## 上傳到 GitHub

`.gitignore` 已排除 `node_modules/`、`.env` 與執行時產生的資料庫，直接把整個資料夾加入版本控制即可。
建議用這份當作新的乾淨起點，放在 `main`（或另開分支），不要和舊的 `develop` 分支合併，以免把舊的錯誤帶回來：

```bash
cd course-management-system
git init
git add .
git commit -m "整理後的課程查詢系統"
git branch -M main
git remote add origin https://github.com/<帳號>/<repo>.git
git push -u origin main
```

已經有 repo 的話：先在本機 clone 下來、切到新分支（例如 `git switch -c cleanup`），
把舊檔案刪掉、放入這份的內容，`git add -A` 後 commit、push，再開 Pull Request 合併。

## 注意事項

- 本系統為課程專題 DEMO，課程資料取自學校課程查詢系統 115-1 學期的匯出檔，不代表最新課表。
- 登入頁的驗證碼只是前端防呆；真正的帳密驗證、錯誤次數限制（同帳號 15 分鐘 5 次）都在後端。
- 前端閒置 15 分鐘自動登出；後端登入狀態 2 小時沒有操作就逾時。
