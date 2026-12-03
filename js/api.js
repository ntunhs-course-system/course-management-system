/**
 * 北護課程查詢系統 - API 服務層 (Service Layer)
 * ------------------------------------------------------------
 * 串接真實後端 API 時，只需修改下方 API_CONFIG：
 * 1. 將 USE_MOCK 改為 false
 * 2. 將 BASE_URL 改為實際後端伺服器網址（例如 "https://api.ntunhs.edu.tw/course/v1"）
 */
(function (global) {
    "use strict";

    const API_CONFIG = {
        USE_MOCK: true, // true: 使用 localStorage 模擬資料；false: 串接真實 RESTful API
        BASE_URL: "/api/v1",
        TIMEOUT_MS: 10000
    };

    const STORAGE_KEYS = {
        COURSES: "ntunhs_courses_v1",
        USERS: "ntunhs_users_v1",
        SCHEDULE: "ntunhs_schedule_115_1",
        CURRENT_USER: "ntunhs_current_user",
        AUTH_TOKEN: "ntunhs_auth_token",
        LOGIN_FAILS: "ntunhs_login_fails"
    };

    /**
     * 統一 HTTP 請求封裝（自動附加 Bearer Token 與逾時控制）
     */
    async function httpRequest(endpoint, options = {}) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), API_CONFIG.TIMEOUT_MS);

        const token = sessionStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
        const headers = Object.assign(
            { "Content-Type": "application/json" },
            token ? { Authorization: `Bearer ${token}` } : {},
            options.headers || {}
        );

        try {
            const response = await fetch(`${API_CONFIG.BASE_URL}${endpoint}`, {
                ...options,
                headers,
                signal: controller.signal
            });

            if (response.status === 401) {
                sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
                sessionStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
                window.location.href = "index.html";
                throw new Error("登入憑證已過期，請重新登入");
            }

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.message || `請求失敗 (${response.status})`);
            }
            return data;
        } finally {
            clearTimeout(timer);
        }
    }

    /**
     * 課程欄位標準化轉換器（相容中英文後端 JSON 欄位）
     */
    function normalizeCourse(raw, fallbackIdx = 0) {
        if (raw && raw.name && raw.day && raw.period) {
            return {
                serialNo: raw.serialNo || String(10674850 + (raw.id || fallbackIdx)),
                restriction: raw.restriction || "無",
                summary: raw.summary || "暫無課程摘要",
                ...raw
            };
        }
        const dayMap = { "一": "星期一", "二": "星期二", "三": "星期三", "四": "星期四", "五": "星期五", "六": "星期六" };
        const gradeMap = { 1: "一年級", 2: "二年級", 3: "三年級", 4: "四年級" };
        const rawTime = String(raw["上課時間"] || "").trim();
        const timeMatch = /^([一二三四五六])\s*(.+)$/.exec(rawTime);

        return {
            id: Number(raw["系統序號"] || raw.id) || (fallbackIdx + 1),
            serialNo: String(raw["系統序號"] || raw.serialNo || ""),
            code: String(raw["課號"] || raw.code || ""),
            name: String(raw["課程名稱"] || raw.name || ""),
            semester: String(raw["學期"] || raw.semester || "115-1"),
            department: String(raw["開課系所"] || raw.department || ""),
            program: String(raw["部別"] || raw.program || "日間部"),
            grade: gradeMap[Number(raw["年級"])] || String(raw["年級"] || raw.grade || ""),
            className: String(raw["開課班級"] || raw.className || ""),
            teacher: String(raw["授課教師"] || raw.teacher || ""),
            credits: Number(raw["學分"] ?? raw.credits ?? 0),
            type: String(raw["必選修"] || raw.type || "選修"),
            day: timeMatch ? (dayMap[timeMatch[1]] || "星期一") : (raw.day || "星期一"),
            period: timeMatch ? timeMatch[2].trim() : (raw.period || "1-2"),
            classroom: String(raw["教室"] || raw.classroom || ""),
            students: Number(raw["修課人數"] ?? raw.students ?? 0),
            summary: String(raw["課程摘要"] || raw.summary || "暫無課程摘要"),
            restriction: String(raw["修課限制"] || raw.restriction || "無")
        };
    }

    /**
     * 統一對外 API 介面（前端頁面只需呼叫 CourseAPI.*，無需關心底層是 Mock 或 REST API）
     */
    const CourseAPI = {
        config: API_CONFIG,
        keys: STORAGE_KEYS,
        normalizeCourse,

        /* --- 認證與帳號 --- */
        async login(account, password) {
            if (!API_CONFIG.USE_MOCK) {
                const res = await httpRequest("/auth/login", {
                    method: "POST",
                    body: JSON.stringify({ account, password })
                });
                if (res.token) sessionStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, res.token);
                if (res.user) sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(res.user));
                return res.user;
            }
            return null; // Mock 模式由 script.js 本地驗證處理
        },

        async resetPassword(payload) {
            if (!API_CONFIG.USE_MOCK) {
                return httpRequest("/auth/reset-password", {
                    method: "POST",
                    body: JSON.stringify(payload)
                });
            }
            return { success: true };
        },

        async updateProfile(account, payload) {
            if (!API_CONFIG.USE_MOCK) {
                return httpRequest(`/users/${encodeURIComponent(account)}/profile`, {
                    method: "PATCH",
                    body: JSON.stringify(payload)
                });
            }
            return { success: true };
        },

        async changePassword(account, oldPassword, newPassword) {
            if (!API_CONFIG.USE_MOCK) {
                return httpRequest(`/users/${encodeURIComponent(account)}/password`, {
                    method: "PUT",
                    body: JSON.stringify({ oldPassword, newPassword })
                });
            }
            return { success: true };
        },

        /* --- 課程查詢與管理 --- */
        async getCourses(params = {}) {
            if (!API_CONFIG.USE_MOCK) {
                const qs = new URLSearchParams(params).toString();
                const list = await httpRequest(`/courses${qs ? "?" + qs : ""}`);
                return Array.isArray(list) ? list.map((item, idx) => normalizeCourse(item, idx)) : [];
            }
            const raw = localStorage.getItem(STORAGE_KEYS.COURSES);
            return raw ? JSON.parse(raw).map((item, idx) => normalizeCourse(item, idx)) : null;
        },

        async createCourse(courseData) {
            if (!API_CONFIG.USE_MOCK) {
                return httpRequest("/courses", {
                    method: "POST",
                    body: JSON.stringify(courseData)
                });
            }
            return courseData;
        },

        async updateCourse(courseId, courseData) {
            if (!API_CONFIG.USE_MOCK) {
                return httpRequest(`/courses/${encodeURIComponent(courseId)}`, {
                    method: "PUT",
                    body: JSON.stringify(courseData)
                });
            }
            return courseData;
        },

        async deleteCourse(courseId) {
            if (!API_CONFIG.USE_MOCK) {
                return httpRequest(`/courses/${encodeURIComponent(courseId)}`, {
                    method: "DELETE"
                });
            }
            return { success: true };
        },

        async importCourses(semester, mode, rows) {
            if (!API_CONFIG.USE_MOCK) {
                return httpRequest("/courses/import", {
                    method: "POST",
                    body: JSON.stringify({ semester, mode, courses: rows })
                });
            }
            return { success: true, importedCount: rows.length };
        },

        /* --- 學生預選模擬課表 --- */
        async getSchedule(studentId, semester = "115-1") {
            if (!API_CONFIG.USE_MOCK) {
                return httpRequest(`/students/${encodeURIComponent(studentId)}/schedule?semester=${encodeURIComponent(semester)}`);
            }
            return JSON.parse(localStorage.getItem(STORAGE_KEYS.SCHEDULE) || "[]");
        },

        async saveSchedule(studentId, courseIds, semester = "115-1") {
            if (!API_CONFIG.USE_MOCK) {
                return httpRequest(`/students/${encodeURIComponent(studentId)}/schedule`, {
                    method: "PUT",
                    body: JSON.stringify({ semester, courseIds })
                });
            }
            localStorage.setItem(STORAGE_KEYS.SCHEDULE, JSON.stringify(courseIds));
            return { success: true };
        },

        /* --- 管理者帳號管理 --- */
        async getUsers() {
            if (!API_CONFIG.USE_MOCK) {
                return httpRequest("/users");
            }
            const raw = localStorage.getItem(STORAGE_KEYS.USERS);
            return raw ? JSON.parse(raw) : null;
        },

        async saveUser(userData, isEdit = false) {
            if (!API_CONFIG.USE_MOCK) {
                const url = isEdit ? `/users/${encodeURIComponent(userData.id)}` : "/users";
                return httpRequest(url, {
                    method: isEdit ? "PUT" : "POST",
                    body: JSON.stringify(userData)
                });
            }
            return userData;
        }
    };

    global.CourseAPI = CourseAPI;
})(window);
