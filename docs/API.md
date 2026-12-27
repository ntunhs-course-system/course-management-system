# 後端 API 說明

## 基本規則

- 所有 API 都在 `/api` 底下，資料格式是 JSON。
- 登入用 cookie（`sid`）。前端與 API 由同一個伺服器提供，瀏覽器會自動帶 cookie。
- 除了 `GET /api/health`、`GET /api/auth/csrf`、`POST /api/auth/login`、`POST /api/auth/logout`，**其他 API 都要先登入**。
- 所有 `POST`、`PUT`、`PATCH`、`DELETE` 請求都必須在 `X-CSRF-Token` Header 帶入有效的 CSRF Token。
- 修改資料前，先呼叫 `GET /api/auth/csrf` 取得目前 Session 對應的 Token。
- API 全域請求限制：每 15 分鐘最多 600 次；資料異動請求另外限制每 15 分鐘最多 120 次。
- 登入狀態 2 小時沒有任何請求就會逾時（有操作會自動延長）。
- 前端統一透過 `frontend/js/api.js` 呼叫，回傳的欄位名稱與本文件相同。

## 錯誤格式

```json
{ "error": { "code": "INVALID_CREDENTIALS", "message": "帳號或密碼錯誤" } }
```

**請用 `code` 判斷，`message` 只拿來顯示。**

| HTTP | code | 意思 |
|---|---|---|
| 400 | `VALIDATION_ERROR` | 參數或欄位格式錯誤（`message` 會說明哪裡錯） |
| 400 | `INVALID_JSON` | 送出的 JSON 格式壞掉 |
| 400 | `WRONG_PASSWORD` | 變更密碼時，目前的密碼打錯 |
| 400 | `WEAK_PASSWORD` | 新密碼不符合規定（至少 8 字、需含英文與數字、不能和舊的一樣） |
| 400 | `CANNOT_MODIFY_SELF` | 管理者想停用自己、把自己改成學生或重設自己的密碼 |
| 401 | `INVALID_CREDENTIALS` | 帳號或密碼錯誤（帳號不存在、停用也回這個） |
| 401 | `NOT_LOGGED_IN` / `SESSION_EXPIRED` / `ACCOUNT_DISABLED` | 沒登入 / 逾時 / 被停用（前端會自動跳回登入頁） |
| 403 | `FORBIDDEN` | 沒有權限（例如學生呼叫管理者 API） |
| 403 | `CSRF_INVALID` | CSRF Token 缺少或驗證失敗 |
| 404 | `NOT_FOUND` / `API_NOT_FOUND` | 找不到資料 / 找不到這個 API |
| 409 | `USERNAME_TAKEN` | 帳號已存在（不分大小寫） |
| 413 | `PAYLOAD_TOO_LARGE` | 傳送的資料太大 |
| 429 | `ACCOUNT_LOCKED` / `TOO_MANY_REQUESTS` | 嘗試次數過多，回應多一個 `retry_after`（秒） |
| 500 | `INTERNAL_ERROR` | 伺服器錯誤 |

---

## 登入與個人帳號 `/api/auth`
| 方法 | 路徑 | 說明 |
|---|---|---|
| GET | `/csrf` | 取得目前 Session 的 CSRF Token，回傳 `{ csrfToken }` |
| POST | `/login` | body `{ username, password }` → `{ ok, user }` |
| POST | `/logout` | 登出 |
| GET | `/me` | 目前登入的使用者 |
| PUT | `/password` | body `{ current_password, new_password }`，成功後其他裝置會被登出 |
| PUT | `/profile` | body `{ email }`，修改自己的電子郵件（空字串＝清除） |

使用者物件（`user`）：

```json
{
  "id": 2, "username": "student", "role": "student", "is_active": true,
  "must_change_password": false, "display_name": "林○安", "department": "資訊管理系",
  "email": null, "created_at": "2026-12-18 03:31:57", "last_login_at": "2026-12-18 03:32:00"
}
```

- 同一個帳號 15 分鐘內登入失敗 5 次會被鎖（`ACCOUNT_LOCKED`），登入成功不算次數。
- `must_change_password = true`：管理者新增的帳號或重設過密碼，前端會要求先改密碼。

---

## 課程 `/api/courses`

### `GET /api/courses/filters?semester=115-1`

查詢條件的下拉選單選項。不給 `semester` 時以最新學期為準。

```json
{
  "semesters": ["115-1"], "semester": "115-1",
  "departments": ["資訊管理系", "..."], "divisions": ["日間部", "進修部(夜間部)"],
  "categories": ["專業必修(系所)", "專業選修(系所)", "通識必修(通識)", "通識選修(通識)"],
  "grades": [1, 2, 3, 4], "max_period": 14
}
```

### `GET /api/courses?semester=115-1&...`

除了學期與關鍵字，**每個條件都可以多選**，用逗號分隔（例如 `department=資訊管理系,護理系&grade=1,2`）。
同一個條件內是「或」，不同條件之間是「且」。

| 參數 | 說明 |
|---|---|
| `semester` | **必填**，例如 `115-1` |
| `department` | 開課系所（完整名稱），可多選 |
| `grade` | 年級 1～7，可多選 |
| `category` | 課別，例如 `通識選修(通識)`，可多選 |
| `division` | 部別，可多選 |
| `weekday` | 星期 1～7（1＝星期一），可多選 |
| `period` | 節次 1～14，可多選；和 `weekday` 一起用＝「選的那幾天、那幾節有上課」（同一個時段） |
| `keyword` | 比對課名（中英）、教師、課號、班級、教室 |
| `page`、`page_size` | 分頁，`page_size` 預設 10、最多 100 |

回傳 `{ total, page, page_size, items }`。每筆課程：

```json
{
  "id": "10675236", "course_no": "0022", "name": "電腦軟體整合應用",
  "name_en": "Computer Software Integrated Application", "semester": "115-1",
  "department": "資訊管理系", "division": "日間部", "grade": 2, "class_name": "資日四80",
  "teachers": "王正航", "credits": 2, "course_type": "選修", "category": "通識選修(通識)",
  "weeks": "全18週", "time_text": "四 3-4", "classroom": "F601", "enrolled": 47,
  "restriction": "本系四技一般生大二以上…",
  "in_wishlist": false, "conflict": false, "cancelled": false
}
```

- `in_wishlist`：已在目前使用者的預選清單
- `conflict`：與目前使用者預選清單裡的**其他**課衝堂
- `cancelled`：課表備註寫著「停開」（停開的課不能加入預選）
- `course_no`：課號＝學校的科目代號（4 碼）。不同班級開同一門課時課號相同，要區分課程請用 `id`（系統序號）
- `course_type`：`必修`／`選修`，由 `category` 自動算出（課別含「必修」就是必修），只用來統計學分

### `GET /api/courses/compare?ids=A,B,C`

一次 1～3 門，依傳入順序回傳完整資料（含 `summary`、`timeslots`）；找不到的放在 `not_found`。

### `GET /api/courses/:id`

單一課程完整資料，多了 `summary`（課程摘要）、`weeks_mask` 與 `timeslots`：

```json
"timeslots": [{ "weekday": 2, "start_period": 3, "end_period": 4 }]
```

---

## 教室 `/api/rooms`

| 方法 | 路徑 | 說明 |
|---|---|---|
| GET | `/buildings` | 14 棟大樓：`{ id, name, prefix, x, y }`（`x`、`y` 是示意圖上的百分比座標） |
| GET | `/?codes=F601、IB01` | 一次查 1～10 間，可以直接帶課程的 `classroom` 欄位 |

```json
{ "items": [
  { "code": "F601", "room_type": "room", "building_id": 6, "building_name": "學思樓", "floor": 6, "has_location": true },
  { "code": "體育教室", "room_type": "special", "building_id": null, "building_name": null, "floor": null, "has_location": false }
] }
```

`has_location = false`（C 開頭、體育教室、校外實習…）時前端只顯示文字，不在地圖標示。

---

## 預選清單 `/api/wishlist`

| 方法 | 路徑 | 說明 |
|---|---|---|
| GET | `/` | 取得自己的預選清單 |
| POST | `/` | body `{ course_id }`，新加入回 201、本來就在回 200 |
| DELETE | `/:courseId` | 移除一門 |
| DELETE | `/` | 清空 |

每個 API 都回傳最新的清單摘要：

```json
{
  "items": [ { "...課程完整資料": "", "has_conflict": true } ],
  "conflicts": [ { "course_a": "10675205", "course_b": "10675210", "weekday": 1, "from_period": 9, "to_period": 10 } ],
  "credits": { "required": 0, "elective": 5, "total": 5, "min": 9, "max": 25, "in_range": false }
}
```

**衝堂判斷**：同一天、節次重疊，而且上課週次也重疊。單週上課與雙週上課的課程在同一時段，不算衝堂。

---

## 管理者：帳號 `/api/admin/users`

| 方法 | 路徑 | 說明 |
|---|---|---|
| GET | `/?role=&is_active=&keyword=&page=&page_size=` | 帳號清單；`keyword` 比對帳號、姓名、系所、電子郵件 |
| POST | `/` | body `{ username, password, role, display_name?, department?, email? }` |
| PATCH | `/:id` | 可改 `display_name`、`department`、`email`、`role`、`is_active` |
| POST | `/:id/reset-password` | body `{ new_password }`，對方所有裝置登出，下次登入須改密碼 |

## 管理者：課程 `/api/admin/courses`

| 方法 | 路徑 | 說明 |
|---|---|---|
| POST | `/` | 新增課程，回傳新課程（id 為 `A00001` 格式） |
| PATCH | `/:id` | 修改課程，只傳要改的欄位 |
| DELETE | `/:id` | 刪除課程，同時從所有學生的預選清單移除 → `{ deleted, removed_from_wishlists }` |
| POST | `/import?dry_run=1` | 批次匯入，body `{ rows: [課程欄位物件, ...] }`；`dry_run=1` 只檢查不寫入 |

匯入回傳 `{ total, valid, imported, errors: [{ row, message }] }`，格式錯誤的列會略過。

可設定的課程欄位：

| 欄位 | 說明 | 規則 |
|---|---|---|
| `name` | 課程名稱 | **必填**，100 字內 |
| `semester` | 學期 | **必填**，格式 `115-1` |
| `department` | 開課系所 | **必填** |
| `credits` | 學分 | **必填**，0～30 |
| `category` | 課別 | **必填**，`專業必修(系所)`、`專業選修(系所)`、`通識必修(通識)`、`通識選修(通識)`；必修／選修由此自動判斷 |
| `course_no` | 課號（科目代號） | 例如 `1855` |
| `name_en` | 英文名稱 | |
| `division` | 部別 | `日間部` / `進修部(夜間部)` |
| `grade` | 年級 | 0～7 |
| `class_name` | 開課班級 | |
| `teachers` | 授課教師 | 多位用「、」分隔 |
| `weeks` | 上課週次 | `全18週`、`第1~9週`、`第1,3,5週`；不填＝全 18 週 |
| `time_text` | 上課時間 | `二 3-4、四 1,6-7`（節次 1～14），會自動重算上課時段 |
| `classroom` | 教室 | 多間用「、」分隔 |
| `enrolled` | 修課人數 | 0～1000 |
| `summary` | 課程摘要 | 3000 字內 |
| `restriction` | 課表備註／修課限制 | 1000 字內；寫「停開」會被視為停開 |

管理者的新增 / 修改 / 刪除都會記在 `app.db`，後端重開、重建課程資料時會自動套回去。
