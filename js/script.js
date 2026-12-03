document.addEventListener("DOMContentLoaded", function () {

    /* ========================================
       共用資料與工具函式（串接 localStorage 同步前後台）
    ======================================== */

    const STORAGE_KEYS = {
        COURSES: "ntunhs_courses_v1",
        USERS: "ntunhs_users_v1",
        SCHEDULE: "ntunhs_schedule_115_1",
        CURRENT_USER: "ntunhs_current_user",
        LOGIN_FAILS: "ntunhs_login_fails"
    };

    const DEFAULT_COURSES = [
        {
            "系統序號": "10674857",
            "課號": "1151331401078012A0",
            "課程名稱": "人文與社會科學統計",
            "學期": "115-1",
            "開課系所": "生死與健康心理諮商系",
            "部別": "日間部",
            "年級": 2,
            "開課班級": "生四二A",
            "授課教師": "陳伯瑋",
            "學分": 2,
            "必選修": "必修",
            "上課時間": "二 3-4",
            "教室": "F602",
            "修課人數": 60,
            "課程摘要": "介紹統計學的各項基本概念、資料檢核與統計特徵量、機率理論與機率分配、抽樣與抽樣分配、估計與檢定、卡方檢定、平均數差異相關、相關係數種類、線性迴歸分析、單因子變異數分析等.",
            "修課限制": "本系四技一般生二年級以上、程式設計課程"
        },
        { id: 1, serialNo: "10675101", code: "1151460103102013A0", semester: "115-1", department: "資訊管理系", grade: "三年級", type: "必修", program: "日間部", name: "系統分析與設計", teacher: "連中岳", className: "資四三A", credits: 3, day: "星期二", period: "5-7", classroom: "F601", students: 45, summary: "修習本課程，同學將瞭解資訊系統開發方法。傳統之結構化分析與設計系統發展方法將先行介紹，另物件導向式系統分析與設計方法為另一主要主題。", restriction: "本系四技一般生三年級以上" },
        { id: 2, serialNo: "10675102", code: "1151460103205013A0", semester: "115-1", department: "資訊管理系", grade: "三年級", type: "選修", program: "日間部", name: "健康政策與策略", teacher: "郭振宗", className: "資日四30", credits: 2, day: "星期一", period: "9-10", classroom: "G202", students: 44, summary: "介紹公共行政、政策分析與策略管理概念，並探討台灣健康政策的演進與現況。", restriction: "無" },
        { id: 3, serialNo: "10675103", code: "1151460103208013A0", semester: "115-1", department: "資訊管理系", grade: "三年級", type: "選修", program: "日間部", name: "SAS基礎資料處理", teacher: "陳宏亮", className: "資日四34", credits: 3, day: "星期三", period: "1-3", classroom: "F601", students: 59, summary: "介紹 SAS 基礎資料處理程序，包含資料輸入、匯入與資料重整。", restriction: "無" },
        { id: 4, serialNo: "10675104", code: "1151460103211013A0", semester: "115-1", department: "資訊管理系", grade: "三年級", type: "選修", program: "日間部", name: "資訊與法律", teacher: "謝翠娟、祝國忠", className: "資日四32", credits: 2, day: "星期三", period: "9-10", classroom: "F607", students: 49, summary: "介紹網路謠言與名譽侵害、智慧財產權、資訊安全、隱私與個資法等法律觀念。", restriction: "無" },
        { id: 5, serialNo: "10675105", code: "1151460104203014A0", semester: "115-1", department: "資訊管理系", grade: "四年級", type: "選修", program: "日間部", name: "進階網路程式設計", teacher: "蔡坤孝", className: "資日四33", credits: 3, day: "星期一", period: "5-7", classroom: "F601", students: 21, summary: "進階前後端網頁整合與實作。", restriction: "需修畢網頁程式設計" },
        { id: 6, serialNo: "10675106", code: "1151460104105014A0", semester: "115-1", department: "資訊管理系", grade: "四年級", type: "選修", program: "日間部", name: "資訊實務實習", teacher: "陳亮均", className: "資日四10", credits: 1, day: "星期六", period: "1-1", classroom: "校外實習", students: 90, summary: "企業實務實習課程。", restriction: "限大四學生" },
        { id: 7, serialNo: "10675107", code: "1151460102104012A0", semester: "115-1", department: "資訊管理系", grade: "二年級", type: "選修", program: "日間部", name: "專案管理", teacher: "林老師", className: "資四二A", credits: 3, day: "星期一", period: "2-4", classroom: "G301", students: 40, summary: "專案規劃、時程控管與風險管理實務。", restriction: "無" },
        { id: 8, serialNo: "10675108", code: "1151460102209012A0", semester: "115-1", department: "資訊管理系", grade: "二年級", type: "選修", program: "日間部", name: "資訊科技創新應用管理", teacher: "張老師", className: "資四二A", credits: 3, day: "星期二", period: "2-4", classroom: "G303", students: 42, summary: "探討新興資訊科技於醫療與健康產業的應用。", restriction: "無" },
        { id: 9, serialNo: "10675109", code: "1151310101051011A0", semester: "115-1", department: "健康事業管理系", grade: "一年級", type: "必修", program: "日間部", name: "當代藝術導論", teacher: "周老師", className: "健管一A", credits: 2, day: "星期三", period: "6-7", classroom: "B301", students: 48, summary: "通識藝術賞析與美學思維。", restriction: "無" },
        { id: 10, serialNo: "10675110", code: "1151310102301012A0", semester: "115-1", department: "健康事業管理系", grade: "二年級", type: "選修", program: "日間部", name: "醫院電腦化實務與應用", teacher: "吳老師", className: "健管二A", credits: 2, day: "星期三", period: "6-7", classroom: "B302", students: 36, summary: "醫院資訊系統（HIS）運作流程與實務。", restriction: "無" },
        { id: 11, serialNo: "10675111", code: "1151210101101011A0", semester: "115-1", department: "護理系", grade: "一年級", type: "必修", program: "日間部", name: "基礎護理學", teacher: "許老師", className: "護理一A", credits: 3, day: "星期四", period: "1-3", classroom: "N201", students: 52, summary: "護理學基本理論與臨床照護技術。", restriction: "限護理系學生" }
    ];

    const DEFAULT_USERS = [
        { id: 1, account: "112460012", name: "林○安", role: "student", department: "資訊管理系", className: "資四三A", system: "四年制大學部", email: "112460012@ntunhs.edu.tw", password: "user1234", status: "active", lastLogin: "2026/11/13 01:20" },
        { id: 2, account: "112460015", name: "陳○婷", role: "student", department: "資訊管理系", className: "資四三A", system: "四年制大學部", email: "112460015@ntunhs.edu.tw", password: "user1234", status: "active", lastLogin: "2026/11/10 21:05" },
        { id: 3, account: "113460022", name: "李○芸", role: "student", department: "資訊管理系", className: "資四二A", system: "四年制大學部", email: "113460022@ntunhs.edu.tw", password: "user1234", status: "active", lastLogin: "—" },
        { id: 4, account: "112460031", name: "黃○翔", role: "student", department: "資訊管理系", className: "資四三A", system: "四年制大學部", email: "112460031@ntunhs.edu.tw", password: "user1234", status: "disabled", lastLogin: "2026/09/02 08:55" },
        { id: 5, account: "admin01", name: "系統管理員", role: "admin", department: "教務處課務組", permissions: "課程、匯入、帳號", createdDate: "2026/08/01", extension: "2001", email: "admin01@ntunhs.edu.tw", password: "admin1234", status: "active", lastLogin: "2026/11/12 16:40" },
        { id: 6, account: "A0000001", name: "陳管理員", role: "admin", department: "教務處課務組", permissions: "課程、匯入、帳號", createdDate: "2026/08/01", extension: "2002", email: "admin@ntunhs.edu.tw", password: "admin1234", status: "active", lastLogin: "2026/11/27 08:00" }
    ];

    function normalizeCourseRecord(raw, fallbackIdx) {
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
        const dayStr = timeMatch ? (dayMap[timeMatch[1]] || "星期一") : "星期一";
        const periodStr = timeMatch ? timeMatch[2].trim() : "1-2";

        return {
            id: Number(raw["系統序號"]) || (fallbackIdx + 1),
            serialNo: String(raw["系統序號"] || ""),
            code: String(raw["課號"] || ""),
            name: String(raw["課程名稱"] || ""),
            semester: String(raw["學期"] || "115-1"),
            department: String(raw["開課系所"] || ""),
            program: String(raw["部別"] || "日間部"),
            grade: gradeMap[Number(raw["年級"])] || String(raw["年級"] || ""),
            className: String(raw["開課班級"] || ""),
            teacher: String(raw["授課教師"] || ""),
            credits: Number(raw["學分"] || 0),
            type: String(raw["必選修"] || "選修"),
            day: dayStr,
            period: periodStr,
            classroom: String(raw["教室"] || ""),
            students: Number(raw["修課人數"] || 0),
            summary: String(raw["課程摘要"] || "暫無課程摘要"),
            restriction: String(raw["修課限制"] || "無")
        };
    }

    function loadCourses() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.COURSES);
            if (raw) {
                return JSON.parse(raw).map((item, idx) => normalizeCourseRecord(item, idx));
            }
        } catch (e) {}
        const normalized = DEFAULT_COURSES.map((item, idx) => normalizeCourseRecord(item, idx));
        localStorage.setItem(STORAGE_KEYS.COURSES, JSON.stringify(normalized));
        return normalized;
    }

    function saveCourses(list) {
        localStorage.setItem(STORAGE_KEYS.COURSES, JSON.stringify(list));
    }

    function loadUsers() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.USERS);
            if (raw) return JSON.parse(raw);
        } catch (e) {}
        localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(DEFAULT_USERS));
        return DEFAULT_USERS.slice();
    }

    function saveUsers(list) {
        localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(list));
    }

    function isValidPassword(pwd) {
        if (!pwd || pwd.length < 8 || pwd.length > 20) return false;
        return /[A-Za-z]/.test(pwd) && /[0-9]/.test(pwd);
    }

    function formatNow() {
        const d = new Date();
        const pad = n => String(n).padStart(2, "0");
        return d.getFullYear() + "/" + pad(d.getMonth() + 1) + "/" + pad(d.getDate()) +
            " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
    }

    // 教室代號解析（UC-08）
    const BUILDING_INFO = {
        F: { name: "學思樓(F)", cx: 272, cy: 83 },
        G: { name: "教學大樓(G)", cx: 381, cy: 105 },
        B: { name: "親仁樓(B)", cx: 483, cy: 79 },
        S: { name: "科技大樓(S)", cx: 473, cy: 213 },
        N: { name: "護理館(N)", cx: 371, cy: 221 }
    };

    function parseClassroomInfo(roomCode) {
        if (!roomCode || roomCode === "校外實習" || roomCode === "TBD" || roomCode.includes("研究室")) {
            return null;
        }
        const match = /^([A-Za-z])(\d)/.exec(roomCode.trim());
        if (!match) return null;
        const prefix = match[1].toUpperCase();
        const floor = match[2];
        const b = BUILDING_INFO[prefix];
        if (!b) return null;
        return {
            code: roomCode.trim(),
            prefix: prefix,
            buildingName: b.name,
            floorText: b.name + " " + floor + "樓",
            shortBadge: roomCode.trim() + " " + b.name.replace(/\([A-Z]\)/, "") + " " + floor + "F",
            cx: b.cx,
            cy: b.cy
        };
    }

    function showToast(message, type) {
        const toastEl = document.getElementById("appToast");
        if (!toastEl) {
            alert(message);
            return;
        }
        toastEl.textContent = message;
        toastEl.className = "toast is-visible" + (type ? " is-" + type : "");
        clearTimeout(showToast._timer);
        showToast._timer = setTimeout(function () {
            toastEl.classList.remove("is-visible");
        }, 2800);
    }

    function updateSidebarBadge(targetId, count) {
        const menuBtn = document.querySelector('.menu-item[data-target="' + targetId + '"]');
        if (!menuBtn) return;
        let badge = menuBtn.querySelector(".menu-badge");
        if (count > 0) {
            if (!badge) {
                badge = document.createElement("span");
                badge.className = "menu-badge";
                menuBtn.appendChild(badge);
            }
            badge.textContent = String(count);
        } else if (badge) {
            badge.remove();
        }
    }

    /* ========================================
       UC-02 閒置逾時自動登出
    ======================================== */
    if (document.body.classList.contains("student-page")) {
        const IDLE_LIMIT_MS = 15 * 60 * 1000;
        let idleTimer = null;

        function resetIdleTimer() {
            clearTimeout(idleTimer);
            idleTimer = setTimeout(function () {
                sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
                alert("您已閒置超過系統時間上限，系統已自動登出，請重新登入。");
                window.location.href = "index.html";
            }, IDLE_LIMIT_MS);
        }

        ["mousemove", "mousedown", "keydown", "scroll", "touchstart"].forEach(function (evt) {
            document.addEventListener(evt, resetIdleTimer, { passive: true });
        });
        resetIdleTimer();
    }


    /* ========================================
       一、登入頁面互動（UC-01）
    ======================================== */

    const loginForm = document.getElementById("loginForm");

    if (loginForm) {
        const captchaCode = document.getElementById("captchaCode");
        const refreshCaptcha = document.getElementById("refreshCaptcha");
        const loginMessage = document.getElementById("loginMessage");
        const rememberAccount = document.getElementById("rememberAccount");
        const accountInput = document.getElementById("account");
        const passwordInput = document.getElementById("password");
        const captchaInput = document.getElementById("captcha");
        const forgotPassword = document.getElementById("forgotPassword");

        function generateCaptcha() {
            if (!captchaCode) return;
            captchaCode.textContent = Math.floor(1000 + Math.random() * 9000);
        }

        generateCaptcha();

        if (refreshCaptcha) {
            refreshCaptcha.addEventListener("click", function () {
                generateCaptcha();
                if (captchaInput) captchaInput.value = "";
            });
        }

        if (accountInput && rememberAccount) {
            const savedAccount = localStorage.getItem("savedAccount");
            if (savedAccount) {
                accountInput.value = savedAccount;
                rememberAccount.checked = true;
            }
        }

        document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const modal = document.getElementById(btn.getAttribute("data-close-modal"));
                if (modal) modal.classList.remove("is-open");
            });
        });

        loginForm.addEventListener("submit", function (event) {
            event.preventDefault();

            const account = accountInput.value.trim();
            const password = passwordInput.value;
            const captcha = captchaInput.value.trim();

            loginMessage.style.color = "#dc2626";

            if (!account) {
                loginMessage.textContent = "請輸入帳號";
                return;
            }
            if (!password) {
                loginMessage.textContent = "請輸入密碼";
                return;
            }
            if (!captcha) {
                loginMessage.textContent = "請輸入驗證碼";
                return;
            }

            const failMap = JSON.parse(localStorage.getItem(STORAGE_KEYS.LOGIN_FAILS) || "{}");
            if ((failMap[account] || 0) >= 5) {
                loginMessage.textContent = "此帳號連續登入失敗達 5 次，已被系統鎖定，請聯繫管理員或使用忘記密碼重設。";
                return;
            }

            if (captcha !== captchaCode.textContent) {
                loginMessage.textContent = "驗證碼錯誤，請重新輸入";
                generateCaptcha();
                captchaInput.value = "";
                return;
            }

            const users = loadUsers();
            let user = users.find(u => u.account.toLowerCase() === account.toLowerCase());

            if (user && user.status === "disabled") {
                loginMessage.textContent = "此帳號已被停用，無法登入系統。";
                return;
            }

            if (user && user.password && user.password !== password) {
                failMap[account] = (failMap[account] || 0) + 1;
                localStorage.setItem(STORAGE_KEYS.LOGIN_FAILS, JSON.stringify(failMap));
                const remain = 5 - failMap[account];
                loginMessage.textContent = remain > 0
                    ? `帳號或密碼錯誤（剩餘嘗試次數：${remain} 次）`
                    : "連續登入失敗達 5 次，帳號已鎖定！";
                generateCaptcha();
                captchaInput.value = "";
                return;
            }

            delete failMap[account];
            localStorage.setItem(STORAGE_KEYS.LOGIN_FAILS, JSON.stringify(failMap));

            if (!user) {
                const isAdminFallback = /^A/i.test(account) || account.toLowerCase().startsWith("admin");
                user = {
                    id: Date.now(),
                    account: account,
                    name: isAdminFallback ? "系統管理員" : "林○安",
                    role: isAdminFallback ? "admin" : "student",
                    department: "資訊管理系",
                    className: "資四三A",
                    system: "四年制大學部",
                    permissions: "課程、匯入、帳號",
                    createdDate: "2026/08/01",
                    extension: "2001",
                    email: account + "@ntunhs.edu.tw",
                    status: "active",
                    lastLogin: formatNow()
                };
            } else {
                user.lastLogin = formatNow();
                saveUsers(users);
            }

            if (rememberAccount && rememberAccount.checked) {
                localStorage.setItem("savedAccount", account);
            } else {
                localStorage.removeItem("savedAccount");
            }

            sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(user));

            const isAdmin = user.role === "admin";
            loginMessage.style.color = "#059669";
            loginMessage.textContent = isAdmin
                ? "登入成功，正在進入管理者畫面…"
                : "登入成功，正在進入學生畫面…";

            setTimeout(function () {
                window.location.href = isAdmin ? "admin.html" : "student.html";
            }, 400);
        });

        if (forgotPassword) {
            forgotPassword.addEventListener("click", function (event) {
                event.preventDefault();
                const modal = document.getElementById("forgotPasswordModal");
                const fpForm = document.getElementById("forgotPasswordForm");
                const fpMsg = document.getElementById("fpMessage");
                if (fpForm) fpForm.reset();
                if (fpMsg) fpMsg.textContent = "";
                if (modal) modal.classList.add("is-open");
            });
        }

        const forgotPasswordForm = document.getElementById("forgotPasswordForm");
        if (forgotPasswordForm) {
            forgotPasswordForm.addEventListener("submit", function (event) {
                event.preventDefault();
                const acc = document.getElementById("fpAccount").value.trim();
                const email = document.getElementById("fpEmail").value.trim();
                const newPwd = document.getElementById("fpNewPassword").value;
                const confirmPwd = document.getElementById("fpConfirmPassword").value;
                const fpMsg = document.getElementById("fpMessage");

                fpMsg.style.color = "#dc2626";
                if (!acc || !email) {
                    fpMsg.textContent = "請填寫帳號與電子郵件以驗證身分。";
                    return;
                }
                const users = loadUsers();
                const targetUser = users.find(u => u.account.toLowerCase() === acc.toLowerCase());
                if (!targetUser || targetUser.email.toLowerCase() !== email.toLowerCase()) {
                    fpMsg.textContent = "帳號與電子郵件不符，身分驗證失敗。";
                    return;
                }
                if (!isValidPassword(newPwd)) {
                    fpMsg.textContent = "新密碼長度須為 8-20 碼，且包含英文字母及數字。";
                    return;
                }
                if (newPwd !== confirmPwd) {
                    fpMsg.textContent = "兩次輸入的新密碼不一致。";
                    return;
                }

                targetUser.password = newPwd;
                saveUsers(users);

                const failMap = JSON.parse(localStorage.getItem(STORAGE_KEYS.LOGIN_FAILS) || "{}");
                delete failMap[targetUser.account];
                localStorage.setItem(STORAGE_KEYS.LOGIN_FAILS, JSON.stringify(failMap));

                fpMsg.style.color = "#059669";
                fpMsg.textContent = "密碼重設成功！請使用新密碼登入。";
                setTimeout(function () {
                    document.getElementById("forgotPasswordModal").classList.remove("is-open");
                }, 900);
            });
        }
    }


    /* ========================================
       二、學生端功能（UC-03 ~ UC-10）
    ======================================== */

    const courseTableBody = document.getElementById("courseTableBody");

    if (courseTableBody && !document.body.classList.contains("admin-page")) {

        let currentUser = null;
        try {
            currentUser = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.CURRENT_USER));
        } catch (e) {}
        if (!currentUser) {
            currentUser = loadUsers().find(u => u.role === "student");
        }

        const topbarStudentInfo = document.getElementById("topbarStudentInfo");
        if (topbarStudentInfo && currentUser) {
            topbarStudentInfo.textContent = `${currentUser.name} (${currentUser.className || "資四三A"})`;
        }

        const studentLogout = document.getElementById("studentLogout");
        if (studentLogout) {
            studentLogout.addEventListener("click", function (e) {
                e.preventDefault();
                if (confirm("確定要登出系統嗎？")) {
                    sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
                    window.location.href = "index.html";
                }
            });
        }

        const menuItems = document.querySelectorAll(".menu-item");
        const contentSections = document.querySelectorAll(".content-section");
        const pageTitle = document.getElementById("pageTitle");
        const pageBreadcrumb = document.getElementById("pageBreadcrumb");

        const pageNames = {
            "course-search": "課程查詢",
            "course-compare": "課程比較",
            "course-schedule": "預選課模擬",
            "account": "個人帳號"
        };

        function switchPage(targetId) {
            const targetSection = document.getElementById(targetId);
            if (!targetSection) return;

            menuItems.forEach(menu => menu.classList.remove("active"));
            contentSections.forEach(section => section.classList.remove("active"));

            const activeMenu = document.querySelector('.menu-item[data-target="' + targetId + '"]');
            if (activeMenu) activeMenu.classList.add("active");

            targetSection.classList.add("active");

            const currentName = pageNames[targetId] || "學生功能";
            if (pageTitle) pageTitle.textContent = currentName;
            if (pageBreadcrumb) {
                pageBreadcrumb.textContent = "學生端 / " + currentName;
            }
        }

        menuItems.forEach(item => {
            item.addEventListener("click", function () {
                if (item.dataset.target === "course-compare") {
                    renderCompareCourses();
                }
                if (item.dataset.target === "course-schedule") {
                    renderSchedule();
                }
                switchPage(item.dataset.target);
            });
        });

        const courses = loadCourses();
        const validCourseIdSet = new Set(courses.map(c => c.id));
        let savedScheduleIds = [];
        try {
            savedScheduleIds = JSON.parse(localStorage.getItem(STORAGE_KEYS.SCHEDULE) || "[]")
                .filter(id => validCourseIdSet.has(id));
        } catch (e) {}

        const selectedScheduleIds = new Set(savedScheduleIds);
        const selectedCompareIds = new Set();
        const maxCompareCourses = 3;

        const pageSize = 5;
        let filteredCourses = courses.slice();
        let currentPage = 1;

        const semesterSelect = document.getElementById("filterSemester");
        const departmentSelect = document.getElementById("filterDepartment");
        const gradeSelect = document.getElementById("filterGrade");
        const typeSelect = document.getElementById("filterType");
        const programSelect = document.getElementById("filterProgram");
        const daySelect = document.getElementById("filterDay");
        const keywordInput = document.getElementById("filterKeyword");
        const resultCount = document.getElementById("resultCount");
        const paginationInfo = document.getElementById("paginationInfo");
        const pageButtons = document.getElementById("pageButtons");
        const prevPage = document.getElementById("prevPage");
        const nextPage = document.getElementById("nextPage");

        function getCoursePeriods(course) {
            const parts = String(course.period).split("-").map(Number);
            if (parts.length === 1 && !isNaN(parts[0])) return [parts[0]];
            if (parts.length !== 2 || isNaN(parts[0]) || isNaN(parts[1])) return [];
            const res = [];
            for (let i = parts[0]; i <= parts[1]; i++) res.push(i);
            return res;
        }

        function isCourseConflict(courseA, courseB) {
            if (courseA.id === courseB.id) return false;
            if (courseA.day !== courseB.day) return false;
            const pA = getCoursePeriods(courseA);
            const pB = getCoursePeriods(courseB);
            return pA.some(p => pB.includes(p));
        }

        function getSelectedCourses() {
            return courses.filter(c => selectedScheduleIds.has(c.id));
        }

        function getConflictsWithSchedule(targetCourse) {
            return getSelectedCourses().filter(sel => isCourseConflict(targetCourse, sel));
        }

        /* ----- 同日課程與教室位置懸浮視窗 ----- */
        const classroomModal = document.getElementById("classroomModal");

        function getSameDayCourseRowsHtml(course) {
            const sameDayMap = new Map();
            getSelectedCourses().forEach(c => {
                if (c.day === course.day) sameDayMap.set(c.id, c);
            });
            sameDayMap.set(course.id, course);

            const sameDayList = Array.from(sameDayMap.values()).sort((a, b) => {
                return (getCoursePeriods(a)[0] || 0) - (getCoursePeriods(b)[0] || 0);
            });

            return sameDayList.map(c => `
                <tr>
                    <td>${c.period}</td>
                    <td>${c.name}${c.id === course.id ? "（本課程）" : ""}</td>
                    <td>${c.classroom}</td>
                </tr>
            `).join("");
        }

        function openClassroomLocation(course) {
            const loc = parseClassroomInfo(course.classroom);
            if (!loc || !classroomModal) return;

            document.getElementById("locCourseName").textContent = course.name;
            document.getElementById("locClassName").textContent = course.className;
            document.getElementById("locTeacher").textContent = course.teacher;
            document.getElementById("locTime").textContent = `${course.day.replace("星期", "")} ${course.period}`;
            document.getElementById("locRoomCode").textContent = course.classroom;
            document.getElementById("locBuildingFloor").textContent = loc.floorText;
            document.getElementById("mapHighlightBadge").textContent = loc.shortBadge;

            const ring = document.getElementById("mapTargetRing");
            if (ring) {
                ring.setAttribute("cx", String(loc.cx));
                ring.setAttribute("cy", String(loc.cy));
            }

            const sameDayTitle = document.getElementById("sameDayTitle");
            if (sameDayTitle) sameDayTitle.textContent = `同日課程（${course.day}）`;

            const sameDayBody = document.getElementById("sameDayCoursesBody");
            if (sameDayBody) {
                sameDayBody.innerHTML = getSameDayCourseRowsHtml(course);
            }

            classroomModal.classList.add("is-open");
        }

        if (classroomModal) {
            classroomModal.addEventListener("click", function (event) {
                if (event.target === classroomModal) {
                    classroomModal.classList.remove("is-open");
                }
            });
        }

        /* ----- 課程完整詳情彈窗（隱藏系統序號 + 整合教室位置與同日課程） ----- */
        const courseDetailModal = document.getElementById("courseDetailModal");
        let activeModalCourseId = null;

        function openCourseDetailModal(course) {
            if (!course || !courseDetailModal) return;
            activeModalCourseId = course.id;

            const setVal = (id, text) => {
                const el = document.getElementById(id);
                if (el) el.textContent = text;
            };

            const loc = parseClassroomInfo(course.classroom);

            setVal("detailModalTitle", course.name);
            setVal("detailModalSerial", `課號：${course.code || "—"}`);
            setVal("detailSemester", course.semester || "115-1");
            setVal("detailDeptGrade", `${course.department || "—"}（${course.program || "日間部"} ${course.grade || ""}）`);
            setVal("detailClass", course.className || "—");
            setVal("detailTeacher", course.teacher || "—");
            setVal("detailTypeCredits", `${course.type || "選修"} / ${course.credits || 0} 學分`);
            setVal("detailTimeRoom", `${course.day.replace("星期", "")} ${course.period} / ${course.classroom || "—"}`);
            setVal("detailBuildingFloor", loc ? loc.floorText : (course.classroom || "—"));
            setVal("detailRestriction", course.restriction || "無");
            setVal("detailSummary", course.summary || "暫無課程摘要");

            const conflicts = getConflictsWithSchedule(course);
            const studentsConflictEl = document.getElementById("detailStudentsConflict");
            if (studentsConflictEl) {
                const statusBadge = conflicts.length > 0
                    ? `<span class="status-badge is-conflict">衝堂（與 ${conflicts.map(x => x.name).join("、")}）</span>`
                    : '<span class="status-badge is-ok">無衝堂</span>';
                studentsConflictEl.innerHTML = `${course.students || 0} 人 ｜ ${statusBadge}`;
            }

            const sameDayTitle = document.getElementById("detailSameDayTitle");
            if (sameDayTitle) sameDayTitle.textContent = `同日課程（${course.day}）`;

            const detailSameDayBody = document.getElementById("detailSameDayBody");
            if (detailSameDayBody) {
                detailSameDayBody.innerHTML = getSameDayCourseRowsHtml(course);
            }

            const mapBtn = document.getElementById("detailMapBtn");
            if (mapBtn) {
                mapBtn.style.display = loc ? "" : "none";
            }

            const cmpBtn = document.getElementById("detailCompareBtn");
            if (cmpBtn) {
                const inCmp = selectedCompareIds.has(course.id);
                cmpBtn.textContent = inCmp ? "移出課程比較" : "加入課程比較";
            }

            const toggleBtn = document.getElementById("detailToggleScheduleBtn");
            if (toggleBtn) {
                const inSchedule = selectedScheduleIds.has(course.id);
                toggleBtn.textContent = inSchedule ? "移出預選清單" : "加入預選清單";
                toggleBtn.className = inSchedule ? "secondary-button" : "primary-button";
            }

            courseDetailModal.classList.add("is-open");
        }

        const detailMapBtn = document.getElementById("detailMapBtn");
        if (detailMapBtn) {
            detailMapBtn.addEventListener("click", function () {
                if (activeModalCourseId == null) return;
                const course = courses.find(c => c.id === activeModalCourseId);
                if (courseDetailModal) courseDetailModal.classList.remove("is-open");
                if (course) openClassroomLocation(course);
            });
        }

        const detailCompareBtn = document.getElementById("detailCompareBtn");
        if (detailCompareBtn) {
            detailCompareBtn.addEventListener("click", function () {
                if (activeModalCourseId == null) return;
                if (selectedCompareIds.has(activeModalCourseId)) {
                    selectedCompareIds.delete(activeModalCourseId);
                    showToast("已移出課程比較清單", "success");
                } else {
                    if (selectedCompareIds.size >= maxCompareCourses) {
                        showToast("比較清單最多只能勾選 3 門課程，請先移除一門。", "error");
                        return;
                    }
                    selectedCompareIds.add(activeModalCourseId);
                    showToast("已加入課程比較清單", "success");
                }
                updateCompareCount();
                renderCourses();
                if (courseDetailModal) courseDetailModal.classList.remove("is-open");
            });
        }

        const detailToggleScheduleBtn = document.getElementById("detailToggleScheduleBtn");
        if (detailToggleScheduleBtn) {
            detailToggleScheduleBtn.addEventListener("click", function () {
                if (activeModalCourseId == null) return;
                toggleScheduleCourse(activeModalCourseId);
                if (courseDetailModal) courseDetailModal.classList.remove("is-open");
            });
        }

        document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const modal = document.getElementById(btn.getAttribute("data-close-modal"));
                if (modal) modal.classList.remove("is-open");
            });
        });

        if (courseDetailModal) {
            courseDetailModal.addEventListener("click", function (event) {
                if (event.target === courseDetailModal) {
                    courseDetailModal.classList.remove("is-open");
                }
            });
        }

        /* ----- 課程查詢列表渲染 ----- */
        function renderCourses() {
            const totalPages = Math.max(1, Math.ceil(filteredCourses.length / pageSize));
            currentPage = Math.min(currentPage, totalPages);

            const startIndex = (currentPage - 1) * pageSize;
            const pageCourses = filteredCourses.slice(startIndex, startIndex + pageSize);

            courseTableBody.innerHTML = "";

            if (pageCourses.length === 0) {
                courseTableBody.innerHTML =
                    '<tr><td colspan="11" class="empty-result">查無符合條件的課程</td></tr>';
            } else {
                pageCourses.forEach(course => {
                    const row = document.createElement("tr");
                    const loc = parseClassroomInfo(course.classroom);
                    const classroomCell = loc
                        ? `<a href="#" class="classroom-link" data-course-id="${course.id}">${course.classroom}</a>`
                        : `<span>${course.classroom}</span>`;

                    const inSchedule = selectedScheduleIds.has(course.id);
                    const hasRestriction = course.restriction && course.restriction !== "無";

                    row.innerHTML = `
                        <td><input type="checkbox" class="compare-checkbox" value="${course.id}" ${selectedCompareIds.has(course.id) ? "checked" : ""} aria-label="選擇比較 ${course.name}"></td>
                        <td>
                            <button type="button" class="course-name-btn" data-course-id="${course.id}" title="點擊檢視課程摘要與完整資訊">
                                ${course.name}
                            </button>
                        </td>
                        <td>${course.teacher}</td>
                        <td>${course.className}</td>
                        <td>${course.credits}</td>
                        <td>${course.type}</td>
                        <td>${course.day.replace("星期", "")} ${course.period}</td>
                        <td>${classroomCell}</td>
                        <td>${course.students}</td>
                        <td>
                            <span class="restriction-pill ${hasRestriction ? "" : "is-none"}" title="${course.restriction || "無"}">
                                ${course.restriction || "無"}
                            </span>
                        </td>
                        <td>
                            <button
                                type="button"
                                class="small-button add-course-button ${inSchedule ? "is-selected" : ""}"
                                data-course-id="${course.id}">
                                ${inSchedule ? "移除預選" : "加入預選"}
                            </button>
                        </td>
                    `;
                    courseTableBody.appendChild(row);
                });
            }

            if (resultCount) {
                resultCount.textContent = "查詢結果：共 " + filteredCourses.length + " 筆";
            }
            if (paginationInfo) {
                paginationInfo.textContent = "第 " + currentPage + " / " + totalPages + " 頁";
            }
            if (prevPage) prevPage.disabled = currentPage === 1;
            if (nextPage) nextPage.disabled = currentPage === totalPages;

            if (pageButtons) {
                pageButtons.innerHTML = "";
                for (let page = 1; page <= totalPages; page++) {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.className = "page-number" + (page === currentPage ? " active" : "");
                    button.textContent = page;
                    button.addEventListener("click", function () {
                        currentPage = page;
                        renderCourses();
                    });
                    pageButtons.appendChild(button);
                }
            }
        }

        /* ----- 課程比較功能 ----- */
        const compareCourseList = document.getElementById("compareCourseList");
        const compareCount = document.getElementById("compareCount");
        const compareBarText = document.getElementById("compareBarText");
        const startCompareButton = document.getElementById("startCompare");

        function updateCompareCount() {
            const selectedNames = courses
                .filter(c => selectedCompareIds.has(c.id))
                .map(c => c.name);

            if (compareCount) {
                compareCount.textContent =
                    "目前選擇 " + selectedCompareIds.size + " / " + maxCompareCourses + " 門課程";
            }
            if (compareBarText) {
                compareBarText.textContent = selectedNames.length > 0
                    ? `比較清單 (${selectedNames.length}/${maxCompareCourses})：${selectedNames.join("、")}`
                    : `比較清單 (0/${maxCompareCourses})：尚未勾選課程`;
            }

            updateSidebarBadge("course-compare", selectedCompareIds.size);
        }

        function renderCompareCourses() {
            if (!compareCourseList) return;

            const selectedCourses = courses.filter(course => selectedCompareIds.has(course.id));
            updateCompareCount();

            if (selectedCourses.length === 0) {
                compareCourseList.innerHTML =
                    '<p class="empty-result">尚未選擇課程，請返回課程查詢頁勾選課程。</p>';
                return;
            }

            const comparisonRows = [
                ["課號", c => c.code || "—"],
                ["開課系所／部別", c => `${c.department || "—"}（${c.program || "—"} ${c.grade || ""}）`],
                ["授課教師", c => c.teacher],
                ["開課班級", c => c.className],
                ["學分", c => c.credits],
                ["必選修", c => c.type],
                ["星期／節次", c => c.day.replace("星期", "") + " " + c.period],
                ["教室", c => {
                    const loc = parseClassroomInfo(c.classroom);
                    return loc
                        ? `<a href="#" class="classroom-link" data-course-id="${c.id}">${c.classroom}（${loc.floorText}）</a>`
                        : c.classroom;
                }],
                ["修課人數", c => c.students],
                ["與預選課表衝堂", c => {
                    const conflicts = getConflictsWithSchedule(c);
                    if (conflicts.length === 0) {
                        return '<span class="status-badge is-ok">無</span>';
                    }
                    const names = conflicts.map(x => x.name).join("、");
                    return `<span class="status-badge is-conflict">衝堂（與 ${names}）</span>`;
                }],
                ["修課限制", c => c.restriction || "無"],
                ["課程摘要", c => c.summary || "暫無課程摘要"]
            ];

            let tableHTML = '<table class="course-table compare-table"><thead><tr><th>項目</th>';
            selectedCourses.forEach(c => {
                tableHTML += `<th>${c.name}</th>`;
            });
            tableHTML += '</tr></thead><tbody>';

            comparisonRows.forEach(([label, getValue]) => {
                tableHTML += `<tr><th>${label}</th>`;
                selectedCourses.forEach(c => {
                    tableHTML += `<td>${getValue(c)}</td>`;
                });
                tableHTML += '</tr>';
            });

            tableHTML += '<tr><th>操作</th>';
            selectedCourses.forEach(c => {
                const inSch = selectedScheduleIds.has(c.id);
                tableHTML += `<td>
                    <button type="button" class="small-button compare-add-schedule-btn ${inSch ? "is-selected" : ""}" data-course-id="${c.id}">
                        ${inSch ? "已加入預選" : "加入預選"}
                    </button>
                    <button type="button" class="secondary-button remove-compare-button" style="padding: 6px 10px; font-size: 13px;" data-course-id="${c.id}">
                        移出比較
                    </button>
                </td>`;
            });
            tableHTML += '</tr></tbody></table>';

            compareCourseList.innerHTML = tableHTML;
        }

        courseTableBody.addEventListener("change", function (event) {
            if (!event.target.classList.contains("compare-checkbox")) return;
            const courseId = Number(event.target.value);

            if (event.target.checked) {
                if (selectedCompareIds.size >= maxCompareCourses) {
                    event.target.checked = false;
                    showToast("比較清單最多只能勾選 3 門課程，請先移除一門。", "error");
                    return;
                }
                selectedCompareIds.add(courseId);
            } else {
                selectedCompareIds.delete(courseId);
            }
            updateCompareCount();
        });

        if (startCompareButton) {
            startCompareButton.addEventListener("click", function () {
                if (selectedCompareIds.size === 0) {
                    showToast("請先勾選至少一門課程，再開始比較。", "error");
                    return;
                }
                renderCompareCourses();
                switchPage("course-compare");
            });
        }

        if (compareCourseList) {
            compareCourseList.addEventListener("click", function (event) {
                const removeButton = event.target.closest(".remove-compare-button");
                if (removeButton) {
                    selectedCompareIds.delete(Number(removeButton.dataset.courseId));
                    renderCourses();
                    renderCompareCourses();
                    return;
                }

                const addSchBtn = event.target.closest(".compare-add-schedule-btn");
                if (addSchBtn) {
                    const cid = Number(addSchBtn.dataset.courseId);
                    toggleScheduleCourse(cid);
                    renderCompareCourses();
                    return;
                }

                const locLink = event.target.closest(".classroom-link");
                if (locLink) {
                    event.preventDefault();
                    const c = courses.find(x => x.id === Number(locLink.dataset.courseId));
                    if (c) openClassroomLocation(c);
                }
            });
        }

        const clearCompareButton = document.getElementById("clearCompare");
        if (clearCompareButton) {
            clearCompareButton.addEventListener("click", function () {
                selectedCompareIds.clear();
                renderCourses();
                renderCompareCourses();
            });
        }

        const backToSearchButton = document.getElementById("backToSearch");
        if (backToSearchButton) {
            backToSearchButton.addEventListener("click", function () {
                switchPage("course-search");
            });
        }

        function searchCourses() {
            const semester = semesterSelect ? semesterSelect.value : "";
            const department = departmentSelect ? departmentSelect.value : "";
            const grade = gradeSelect ? gradeSelect.value : "";
            const type = typeSelect ? typeSelect.value : "";
            const program = programSelect ? programSelect.value : "";
            const day = daySelect ? daySelect.value : "";
            const keyword = keywordInput ? keywordInput.value.trim().toLowerCase() : "";

            filteredCourses = courses.filter(course => {
                return (!semester || course.semester === semester) &&
                    (!department || department === "全部系所" || course.department === department) &&
                    (!grade || grade === "全部年級" || course.grade === grade) &&
                    (!type || type === "全部" || course.type === type) &&
                    (!program || program === "全部" || course.program === program) &&
                    (!day || day === "全部星期" || course.day === day) &&
                    (!keyword ||
                        course.name.toLowerCase().includes(keyword) ||
                        course.teacher.toLowerCase().includes(keyword) ||
                        String(course.code || "").toLowerCase().includes(keyword) ||
                        String(course.restriction || "").toLowerCase().includes(keyword));
            });

            currentPage = 1;
            renderCourses();
        }

        const searchButton = document.getElementById("searchCourses");
        const clearButton = document.getElementById("clearSearch");

        if (searchButton) searchButton.addEventListener("click", searchCourses);

        if (clearButton) {
            clearButton.addEventListener("click", function () {
                if (semesterSelect) semesterSelect.value = "115-1";
                if (departmentSelect) departmentSelect.value = "全部系所";
                if (gradeSelect) gradeSelect.value = "全部年級";
                if (typeSelect) typeSelect.value = "全部";
                if (programSelect) programSelect.value = "全部";
                if (daySelect) daySelect.value = "全部星期";
                if (keywordInput) keywordInput.value = "";
                searchCourses();
            });
        }

        if (keywordInput) {
            keywordInput.addEventListener("keydown", function (event) {
                if (event.key === "Enter") searchCourses();
            });
        }


        if (prevPage) {
            prevPage.addEventListener("click", function () {
                if (currentPage > 1) {
                    currentPage--;
                    renderCourses();
                }
            });
        }

        if (nextPage) {
            nextPage.addEventListener("click", function () {
                const totalPages = Math.max(1, Math.ceil(filteredCourses.length / pageSize));
                if (currentPage < totalPages) {
                    currentPage++;
                    renderCourses();
                }
            });
        }


        /* ========================================
           四、預選課模擬功能（合併節次 + 可點擊課表）
        ======================================== */

        const requiredCreditsEl = document.getElementById("requiredCredits");
        const electiveCreditsEl = document.getElementById("electiveCredits");
        const totalCreditsEl = document.getElementById("totalCredits");
        const creditAlertBox = document.getElementById("creditAlertBox");
        const conflictDetailBox = document.getElementById("conflictDetailBox");
        const weeklyScheduleBody = document.getElementById("weeklyScheduleBody");
        const clearScheduleButton = document.getElementById("clearSchedule");
        const saveScheduleBtn = document.getElementById("saveScheduleBtn");
        const downloadScheduleBtn = document.getElementById("downloadScheduleBtn");

        function analyzeScheduleConflicts() {
            const selected = getSelectedCourses();
            const conflictCourseIds = new Set();
            const conflictMessages = [];

            const weekdays = ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

            weekdays.forEach(day => {
                const periodMap = {};
                selected.filter(c => c.day === day).forEach(c => {
                    getCoursePeriods(c).forEach(p => {
                        if (!periodMap[p]) periodMap[p] = [];
                        periodMap[p].push(c);
                    });
                });

                const pairPeriods = {};
                Object.keys(periodMap).map(Number).sort((a, b) => a - b).forEach(p => {
                    const list = periodMap[p];
                    if (list.length > 1) {
                        list.forEach(c => conflictCourseIds.add(c.id));
                        const key = list.map(c => c.name).sort().join("」與「");
                        if (!pairPeriods[key]) pairPeriods[key] = [];
                        pairPeriods[key].push(p);
                    }
                });

                Object.entries(pairPeriods).forEach(([names, periods]) => {
                    const pText = periods.length > 1
                        ? `${periods[0]}-${periods[periods.length - 1]}`
                        : `${periods[0]}`;
                    conflictMessages.push(`⚠ 衝堂提醒：${day} 第 ${pText} 節「${names}」時間重疊`);
                });
            });

            return { conflictCourseIds, conflictMessages };
        }

        function updateCreditsAndConflicts() {
            const selected = getSelectedCourses();
            const reqCredits = selected
                .filter(c => c.type === "必修")
                .reduce((sum, c) => sum + Number(c.credits || 0), 0);
            const eleCredits = selected
                .filter(c => c.type !== "必修")
                .reduce((sum, c) => sum + Number(c.credits || 0), 0);
            const total = reqCredits + eleCredits;

            if (requiredCreditsEl) requiredCreditsEl.textContent = String(reqCredits);
            if (electiveCreditsEl) electiveCreditsEl.textContent = String(eleCredits);
            const selectedCourseCountEl = document.getElementById("selectedCourseCount");
            if (selectedCourseCountEl) selectedCourseCountEl.textContent = `${selected.length} 門`;
            if (totalCreditsEl) totalCreditsEl.textContent = `${total} / 25`;

            // 同步更新左側選單底部學分進度條
            const sidebarCreditsText = document.getElementById("sidebarCreditsText");
            const sidebarCreditsBar = document.getElementById("sidebarCreditsBar");
            const sidebarCreditsHint = document.getElementById("sidebarCreditsHint");
            if (sidebarCreditsText) sidebarCreditsText.textContent = `${total} / 25`;
            if (sidebarCreditsBar) {
                const pct = Math.min(100, Math.round((total / 25) * 100));
                sidebarCreditsBar.style.width = `${pct}%`;
                sidebarCreditsBar.style.backgroundColor = total > 25 ? "#dc2626" : (total >= 9 ? "#059669" : "#2b548a");
            }
            if (sidebarCreditsHint) {
                if (total < 9) {
                    sidebarCreditsHint.textContent = `尚差 ${9 - total} 學分達最低門檻`;
                } else if (total > 25) {
                    sidebarCreditsHint.textContent = `已超過上限 ${total - 25} 學分`;
                } else {
                    sidebarCreditsHint.textContent = "已符合四技學分上下限規範";
                }
            }

            if (creditAlertBox) {
                if (total < 9) {
                    creditAlertBox.className = "credit-alert";
                    creditAlertBox.textContent = `⚠ 學分提醒：目前總學分為 ${total} 學分，低於四技每學期最低應修 9 學分下限。`;
                } else if (total > 25) {
                    creditAlertBox.className = "credit-alert is-danger";
                    creditAlertBox.textContent = `⚠ 學分提醒：目前總學分為 ${total} 學分，已超出四技每學期最高 25 學分上限！`;
                } else {
                    creditAlertBox.className = "credit-alert is-ok";
                    creditAlertBox.textContent = `✓ 目前總學分為 ${total} 學分，符合四技每學期 9 至 25 學分規定。`;
                }
            }

            const { conflictCourseIds, conflictMessages } = analyzeScheduleConflicts();
            if (conflictDetailBox) {
                if (conflictMessages.length > 0) {
                    conflictDetailBox.hidden = false;
                    conflictDetailBox.innerHTML = conflictMessages.join("<br>");
                } else {
                    conflictDetailBox.hidden = true;
                    conflictDetailBox.innerHTML = "";
                }
            }

            return conflictCourseIds;
        }

        function renderWeeklySchedule() {
            if (!weeklyScheduleBody) return;

            const selected = getSelectedCourses();
            const { conflictCourseIds } = analyzeScheduleConflicts();
            const weekdays = ["星期一", "星期二", "星期三", "星期四", "星期五"];

            // 計算同星期同節次重疊數（衝堂時不跨列合併，避免跑版）
            const cellOccupants = {};
            weekdays.forEach(day => {
                cellOccupants[day] = {};
                for (let p = 1; p <= 10; p++) cellOccupants[day][p] = [];
            });
            selected.forEach(course => {
                if (!cellOccupants[course.day]) return;
                getCoursePeriods(course).forEach(p => {
                    if (cellOccupants[course.day][p]) {
                        cellOccupants[course.day][p].push(course);
                    }
                });
            });

            // 記錄已被上方 rowspan 合併的儲存格
            const coveredCells = new Set();
            weeklyScheduleBody.innerHTML = "";

            for (let period = 1; period <= 10; period++) {
                const row = document.createElement("tr");
                let rowHTML = `<td>${period}</td>`;

                weekdays.forEach(day => {
                    const cellKey = `${day}-${period}`;
                    if (coveredCells.has(cellKey)) return;

                    const matched = cellOccupants[day][period];

                    if (matched.length === 0) {
                        rowHTML += "<td></td>";
                    } else if (matched.length > 1) {
                        const buttonsHtml = matched.map(c => `
                            <button type="button" class="timetable-block is-conflict" data-course-id="${c.id}" style="margin-bottom:4px;">
                                <span class="timetable-block-title">⚠ ${c.name}</span>
                                <span class="timetable-block-meta">
                                    <span>${c.teacher}</span>
                                    <span class="timetable-room-tag">${c.classroom}</span>
                                </span>
                            </button>
                        `).join("");
                        rowHTML += `<td>${buttonsHtml}</td>`;
                    } else {
                        const c = matched[0];
                        const periods = getCoursePeriods(c).filter(p => p >= 1 && p <= 10);
                        let span = 1;
                        while (
                            period + span <= 10 &&
                            periods.includes(period + span) &&
                            cellOccupants[day][period + span].length === 1 &&
                            cellOccupants[day][period + span][0].id === c.id
                        ) {
                            coveredCells.add(`${day}-${period + span}`);
                            span++;
                        }

                        const isConf = conflictCourseIds.has(c.id);
                        rowHTML += `
                            <td rowspan="${span}">
                                <button type="button" class="timetable-block ${isConf ? "is-conflict" : ""}" data-course-id="${c.id}" title="點擊檢視完整課程資訊">
                                    <span class="timetable-block-title">${c.name}</span>
                                    <span class="timetable-block-meta">
                                        <span>${c.teacher}</span>
                                        <span class="timetable-room-tag">${c.classroom}</span>
                                    </span>
                                </button>
                            </td>
                        `;
                    }
                });

                row.innerHTML = rowHTML;
                weeklyScheduleBody.appendChild(row);
            }
        }

        function renderSchedule() {
            updateCreditsAndConflicts();
            renderWeeklySchedule();
            updateSidebarBadge("course-schedule", selectedScheduleIds.size);
        }

        if (weeklyScheduleBody) {
            weeklyScheduleBody.addEventListener("click", function (event) {
                const blockBtn = event.target.closest(".timetable-block");
                if (!blockBtn) return;
                const course = courses.find(c => c.id === Number(blockBtn.dataset.courseId));
                if (course) openCourseDetailModal(course);
            });
        }

        function toggleScheduleCourse(courseId) {
            const course = courses.find(c => c.id === courseId);
            if (!course) return;

            if (selectedScheduleIds.has(courseId)) {
                selectedScheduleIds.delete(courseId);
                showToast(`已將「${course.name}」移出預選清單`, "success");
            } else {
                const conflicts = getConflictsWithSchedule(course);
                selectedScheduleIds.add(courseId);
                if (conflicts.length > 0) {
                    showToast(`已加入「${course.name}」，注意：與「${conflicts[0].name}」時間衝堂！`, "error");
                } else {
                    showToast(`已將「${course.name}」加入預選清單`, "success");
                }
            }

            renderSchedule();
            renderCourses();
        }

        courseTableBody.addEventListener("click", function (event) {
            const nameBtn = event.target.closest(".course-name-btn");
            if (nameBtn) {
                const course = courses.find(c => c.id === Number(nameBtn.dataset.courseId));
                if (course) openCourseDetailModal(course);
                return;
            }

            const locLink = event.target.closest(".classroom-link");
            if (locLink) {
                event.preventDefault();
                const cid = Number(locLink.dataset.courseId);
                const course = courses.find(c => c.id === cid);
                if (course) openClassroomLocation(course);
                return;
            }

            const addButton = event.target.closest(".add-course-button");
            if (!addButton) return;
            toggleScheduleCourse(Number(addButton.dataset.courseId));
        });

        if (clearScheduleButton) {
            clearScheduleButton.addEventListener("click", function () {
                if (selectedScheduleIds.size === 0) {
                    showToast("目前沒有預選課程。", "error");
                    return;
                }
                if (!confirm("確定要清除全部預選課程嗎？")) return;
                selectedScheduleIds.clear();
                renderSchedule();
                renderCourses();
                showToast("已清除全部預選課程", "success");
            });
        }

        if (saveScheduleBtn) {
            saveScheduleBtn.addEventListener("click", function () {
                (async function () {
                    try {
                        const ids = Array.from(selectedScheduleIds);
                        localStorage.setItem(STORAGE_KEYS.SCHEDULE, JSON.stringify(ids));
                        if (window.CourseAPI) {
                            await window.CourseAPI.saveSchedule(
                                currentUser ? currentUser.account : "guest",
                                ids,
                                semesterSelect ? semesterSelect.value : "115-1"
                            );
                        }
                        showToast("預選清單儲存成功！", "success");
                    } catch (e) {
                        showToast("預選清單儲存失敗，請稍後再試。", "error");
                    }
                })();
            });
        }

        if (downloadScheduleBtn) {
            downloadScheduleBtn.addEventListener("click", function () {
                const selected = getSelectedCourses();
                if (selected.length === 0) {
                    showToast("預選清單為空，無法下載課表。", "error");
                    return;
                }

                const weekdays = ["星期一", "星期二", "星期三", "星期四", "星期五"];
                let rowsHtml = "";
                for (let period = 1; period <= 10; period++) {
                    rowsHtml += `<tr><th>第 ${period} 節</th>`;
                    weekdays.forEach(day => {
                        const matched = selected.filter(c =>
                            c.day === day && getCoursePeriods(c).includes(period)
                        );
                        const cellText = matched.map(c => `${c.name} (${c.teacher} / ${c.classroom})`).join("<br>");
                        rowsHtml += `<td>${cellText}</td>`;
                    });
                    rowsHtml += "</tr>";
                }

                const studentLabel = currentUser
                    ? `${currentUser.account} ${currentUser.name} (${currentUser.className || ""})`
                    : "學生預排課表";

                const htmlDoc = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8">
<title>115-1 學期預排課表 - ${studentLabel}</title>
<style>
  body { font-family: "Microsoft JhengHei", sans-serif; padding: 24px; color: #1e293b; }
  h1 { font-size: 20px; margin-bottom: 6px; }
  p { color: #64748b; font-size: 13px; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #cbd5e1; padding: 10px; text-align: center; font-size: 13px; }
  th { background: #e8f0fc; }
</style>
</head>
<body>
  <h1>國立臺北護理健康大學｜115-1 學期模擬預排課表</h1>
  <p>學生：${studentLabel}（本課表僅供修課規劃模擬，不代表正式選課結果）</p>
  <table>
    <thead><tr><th style="width:80px;">節次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;

                const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8;" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "115-1_預排課表.html";
                a.click();
                URL.revokeObjectURL(url);
                showToast("課表檔案已開始下載", "success");
            });
        }

        renderSchedule();
        updateCompareCount();
        searchCourses();


        /* ========================================
           五、學生個人帳號功能（UC-09、UC-10）
        ======================================== */

        if (currentUser) {
            const setTxt = (id, val) => {
                const el = document.getElementById(id);
                if (el && val) el.textContent = val;

            };
            setTxt("displayStudentId", currentUser.account);
            setTxt("displayName", currentUser.name);
            setTxt("displayDepartment", currentUser.department);
            setTxt("displayClass", currentUser.className || "資四三A");
            setTxt("displaySystem", currentUser.system || "四年制大學部");
            const editEmail = document.getElementById("editEmail");
            if (editEmail && currentUser.email) editEmail.value = currentUser.email;
        }

        const editAccountForm = document.getElementById("editAccountForm");
        if (editAccountForm) {
            editAccountForm.addEventListener("submit", function (event) {
                event.preventDefault();
                const emailInput = document.getElementById("editEmail");
                const newEmail = emailInput.value.trim();
                const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                if (!emailRegex.test(newEmail)) {
                    showToast("電子郵件格式錯誤，請重新輸入！", "error");
                    emailInput.focus();
                    return;
                }
                if (currentUser) {
                    currentUser.email = newEmail;
                    sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(currentUser));
                    const users = loadUsers();
                    const idx = users.findIndex(u => u.account === currentUser.account);
                    if (idx !== -1) {
                        users[idx].email = newEmail;
                        saveUsers(users);
                    }
                }
                showToast("電子郵件已儲存更新！", "success");
            });
        }

        const changePasswordForm = document.getElementById("changePasswordForm");
        if (changePasswordForm) {
            changePasswordForm.addEventListener("submit", function (event) {
                event.preventDefault();
                const oldPwd = document.getElementById("currentPassword").value;
                const newPwd = document.getElementById("newPassword").value;
                const confirmPwd = document.getElementById("confirmPassword").value;

                const expectedOld = (currentUser && currentUser.password) ? currentUser.password : "user1234";
                if (oldPwd !== expectedOld) {
                    showToast("目前密碼輸入錯誤！", "error");
                    return;
                }
                if (!isValidPassword(newPwd)) {
                    showToast("新密碼長度須為 8-20 碼，且包含英文字母及數字！", "error");
                    return;
                }
                if (newPwd === oldPwd) {
                    showToast("新密碼不可與目前密碼相同！", "error");
                    return;
                }
                if (newPwd !== confirmPwd) {
                    showToast("兩次輸入的新密碼不一致！", "error");
                    return;
                }

                if (currentUser) {
                    currentUser.password = newPwd;
                    sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(currentUser));
                    const users = loadUsers();
                    const idx = users.findIndex(u => u.account === currentUser.account);
                    if (idx !== -1) {
                        users[idx].password = newPwd;
                        saveUsers(users);
                    }
                }
                changePasswordForm.reset();
                showToast("密碼更新成功！", "success");
            });
        }
    }


    /* ========================================
       三、管理者端功能（UC-10 ~ UC-21）
    ======================================== */

    if (document.body.classList.contains("admin-page")) {

        let currentAdmin = null;
        try {
            currentAdmin = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.CURRENT_USER));
        } catch (e) {}
        if (!currentAdmin || currentAdmin.role !== "admin") {
            currentAdmin = loadUsers().find(u => u.role === "admin");
        }

        const adminDisplayName = document.getElementById("adminDisplayName");
        if (adminDisplayName && currentAdmin) {
            adminDisplayName.textContent = `${currentAdmin.account} (管理者)`;
        }

        const adminLogout = document.getElementById("adminLogout");
        if (adminLogout) {
            adminLogout.addEventListener("click", function (e) {
                e.preventDefault();
                if (confirm("確定要登出系統嗎？")) {
                    sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
                    window.location.href = "index.html";
                }
            });
        }

        const pageTitles = {
            "course-manage": "課程管理",
            "course-import": "匯入課程",
            "account-manage": "帳號管理",
            "admin-account": "個人帳號"
        };

        const menuItems = document.querySelectorAll(".menu-item");
        const pageTitle = document.getElementById("pageTitle");
        const pageBreadcrumb = document.getElementById("pageBreadcrumb");

        function switchPage(targetId) {
            document.querySelectorAll(".content-section").forEach(function (section) {
                section.classList.toggle("active", section.id === targetId);
            });
            menuItems.forEach(function (item) {
                item.classList.toggle("active", item.dataset.target === targetId);
            });
            if (pageTitle) pageTitle.textContent = pageTitles[targetId] || "";
            if (pageBreadcrumb) {
                pageBreadcrumb.textContent = "管理者端 / " + (pageTitles[targetId] || "");
            }
        }

        menuItems.forEach(function (item) {
            item.addEventListener("click", function () {
                switchPage(item.dataset.target);
            });
        });

        function openModal(id) {
            const el = document.getElementById(id);
            if (el) el.classList.add("is-open");
        }

        function closeModal(id) {
            const el = document.getElementById(id);
            if (el) el.classList.remove("is-open");
        }

        document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
            btn.addEventListener("click", function () {
                closeModal(btn.getAttribute("data-close-modal"));
            });
        });

        document.querySelectorAll(".modal-overlay").forEach(function (overlay) {
            overlay.addEventListener("click", function (event) {
                if (event.target === overlay) {
                    overlay.classList.remove("is-open");
                }
            });
        });

        /* ----- UC-11、UC-13、UC-14、UC-15 課程資料維護 ----- */
        let adminCourses = loadCourses();
        let nextCourseId = adminCourses.reduce((m, c) => Math.max(m, c.id), 0) + 1;
        let filteredAdminCourses = adminCourses.slice();
        let adminCoursePage = 1;
        const adminPageSize = 5;
        let pendingDeleteCourseId = null;

        const adminCourseTableBody = document.getElementById("adminCourseTableBody");
        const adminCourseCount = document.getElementById("adminCourseCount");
        const adminPaginationInfo = document.getElementById("adminPaginationInfo");
        const adminPageButtons = document.getElementById("adminPageButtons");

        function renderAdminCourses() {
            if (!adminCourseTableBody) return;
            const totalPages = Math.max(1, Math.ceil(filteredAdminCourses.length / adminPageSize));
            adminCoursePage = Math.min(adminCoursePage, totalPages);
            const start = (adminCoursePage - 1) * adminPageSize;
            const pageRows = filteredAdminCourses.slice(start, start + adminPageSize);

            if (pageRows.length === 0) {
                adminCourseTableBody.innerHTML =
                    '<tr><td colspan="10" class="empty-result">查無符合條件的課程</td></tr>';
            } else {
                adminCourseTableBody.innerHTML = pageRows.map(function (c) {
                    return (
                        "<tr>" +
                        "<td>" + (c.serialNo || "—") + "</td>" +
                        "<td>" + (c.code || "—") + "</td>" +
                        "<td>" + c.name + "</td>" +
                        "<td>" + c.className + "</td>" +
                        "<td>" + c.teacher + "</td>" +
                        "<td>" + c.credits + "</td>" +
                        "<td>" + c.type + "</td>" +
                        "<td>" + c.day.replace("星期", "") + " " + c.period + "</td>" +
                        "<td>" + c.classroom + "</td>" +
                        '<td>' +
                        '<button type="button" class="small-button edit-course-btn" data-id="' + c.id + '">修改</button> ' +
                        '<button type="button" class="small-button is-danger delete-course-btn" data-id="' + c.id + '">刪除</button>' +
                        "</td>" +
                        "</tr>"
                    );
                }).join("");
            }

            if (adminCourseCount) {
                adminCourseCount.textContent = "課程列表：共 " + filteredAdminCourses.length + " 筆";
            }
            if (adminPaginationInfo) {
                adminPaginationInfo.textContent = "第 " + adminCoursePage + " / " + totalPages + " 頁，每頁 5 筆";
            }

            const prev = document.getElementById("adminPrevPage");
            const next = document.getElementById("adminNextPage");
            if (prev) prev.disabled = adminCoursePage === 1;
            if (next) next.disabled = adminCoursePage === totalPages;

            if (adminPageButtons) {
                adminPageButtons.innerHTML = "";
                for (let page = 1; page <= totalPages; page++) {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.className = "page-number" + (page === adminCoursePage ? " active" : "");
                    button.textContent = String(page);
                    button.addEventListener("click", function () {
                        adminCoursePage = page;
                        renderAdminCourses();
                    });
                    adminPageButtons.appendChild(button);
                }
            }
        }

        function filterAdminCourses() {
            const semester = (document.getElementById("adminFilterSemester") || {}).value || "";
            const department = (document.getElementById("adminFilterDepartment") || {}).value || "";
            const type = (document.getElementById("adminFilterType") || {}).value || "";
            const keyword = ((document.getElementById("adminFilterKeyword") || {}).value || "").trim().toLowerCase();

            filteredAdminCourses = adminCourses.filter(function (c) {
                if (semester && c.semester !== semester) return false;
                if (department && c.department !== department) return false;
                if (type && c.type !== type) return false;
                if (keyword) {
                    const hay = ((c.serialNo || "") + " " + (c.code || "") + " " + c.name + " " + c.teacher).toLowerCase();
                    if (hay.indexOf(keyword) === -1) return false;
                }
                return true;
            });
            adminCoursePage = 1;
            renderAdminCourses();
        }

        const adminSearchBtn = document.getElementById("adminSearchCourses");
        if (adminSearchBtn) adminSearchBtn.addEventListener("click", filterAdminCourses);

        const adminClearBtn = document.getElementById("adminClearSearch");
        if (adminClearBtn) {
            adminClearBtn.addEventListener("click", function () {
                ["adminFilterSemester", "adminFilterDepartment", "adminFilterType", "adminFilterKeyword"].forEach(function (id) {
                    const el = document.getElementById(id);
                    if (el) el.value = "";
                });
                filterAdminCourses();
            });
        }

        const adminPrev = document.getElementById("adminPrevPage");
        const adminNext = document.getElementById("adminNextPage");
        if (adminPrev) {
            adminPrev.addEventListener("click", function () {
                if (adminCoursePage > 1) {
                    adminCoursePage -= 1;
                    renderAdminCourses();
                }
            });
        }
        if (adminNext) {
            adminNext.addEventListener("click", function () {
                const totalPages = Math.max(1, Math.ceil(filteredAdminCourses.length / adminPageSize));
                if (adminCoursePage < totalPages) {
                    adminCoursePage += 1;
                    renderAdminCourses();
                }
            });
        }

        function fillCourseForm(course) {
            document.getElementById("courseEditId").value = course ? String(course.id) : "";
            document.getElementById("courseCode").value = course ? (course.code || "") : "";
            document.getElementById("courseName").value = course ? course.name : "";
            document.getElementById("courseSemester").value = course ? course.semester : "115-1";
            document.getElementById("courseDepartment").value = course ? course.department : "資訊管理系";
            document.getElementById("courseClassName").value = course ? course.className : "";
            document.getElementById("courseTeacher").value = course ? course.teacher : "";
            document.getElementById("courseCredits").value = course ? course.credits : 3;
            document.getElementById("courseType").value = course ? course.type : "必修";
            document.getElementById("courseDay").value = course ? course.day : "星期一";
            document.getElementById("courseClassroom").value = course ? course.classroom : "";
            document.getElementById("courseStudents").value = course ? course.students : 40;
            document.getElementById("courseSummary").value = course ? (course.summary || "") : "";
            document.getElementById("courseRestriction").value = course ? (course.restriction || "") : "";

            let start = 3;
            let end = 4;
            if (course && course.period) {
                const parts = String(course.period).split("-");
                start = parseInt(parts[0], 10) || 3;
                end = parseInt(parts[1] || parts[0], 10) || start;
            }
            document.getElementById("coursePeriodStart").value = String(start);
            document.getElementById("coursePeriodEnd").value = String(end);
        }

        const openAddCourse = document.getElementById("openAddCourse");
        if (openAddCourse) {
            openAddCourse.addEventListener("click", function () {
                document.getElementById("courseModalTitle").textContent = "新增課程";
                fillCourseForm(null);
                openModal("courseModal");
            });
        }

        if (adminCourseTableBody) {
            adminCourseTableBody.addEventListener("click", function (event) {
                const editBtn = event.target.closest(".edit-course-btn");
                const deleteBtn = event.target.closest(".delete-course-btn");
                if (editBtn) {
                    const id = Number(editBtn.dataset.id);
                    const course = adminCourses.find(function (c) { return c.id === id; });
                    if (!course) return;
                    document.getElementById("courseModalTitle").textContent = "修改課程";
                    fillCourseForm(course);
                    openModal("courseModal");
                }
                if (deleteBtn) {
                    const id = Number(deleteBtn.dataset.id);
                    const course = adminCourses.find(function (c) { return c.id === id; });
                    if (!course) return;
                    pendingDeleteCourseId = id;
                    document.getElementById("delCode").textContent = course.code || "—";
                    document.getElementById("delName").textContent = course.name;
                    document.getElementById("delClass").textContent = course.className;
                    openModal("deleteCourseModal");
                }
            });
        }

        const confirmDeleteCourse = document.getElementById("confirmDeleteCourse");
        if (confirmDeleteCourse) {
            confirmDeleteCourse.addEventListener("click", function () {
                if (pendingDeleteCourseId == null) return;
                adminCourses = adminCourses.filter(function (c) { return c.id !== pendingDeleteCourseId; });
                saveCourses(adminCourses);

                try {
                    const sch = JSON.parse(localStorage.getItem(STORAGE_KEYS.SCHEDULE) || "[]")
                        .filter(id => id !== pendingDeleteCourseId);
                    localStorage.setItem(STORAGE_KEYS.SCHEDULE, JSON.stringify(sch));
                } catch (e) {}

                pendingDeleteCourseId = null;
                closeModal("deleteCourseModal");
                filterAdminCourses();
                showToast("課程已刪除，並已同步從學生預選清單移除", "success");
            });
        }

        const courseForm = document.getElementById("courseForm");
        if (courseForm) {
            courseForm.addEventListener("submit", function (event) {
                event.preventDefault();
                const start = parseInt(document.getElementById("coursePeriodStart").value, 10);
                const end = parseInt(document.getElementById("coursePeriodEnd").value, 10);
                if (end < start) {
                    showToast("結束節次不可小於起始節次", "error");
                    return;
                }
                const payload = {
                    code: document.getElementById("courseCode").value.trim(),
                    name: document.getElementById("courseName").value.trim(),
                    semester: document.getElementById("courseSemester").value,
                    department: document.getElementById("courseDepartment").value,
                    grade: "三年級",
                    program: "大學部",
                    className: document.getElementById("courseClassName").value.trim(),
                    teacher: document.getElementById("courseTeacher").value.trim(),
                    credits: Number(document.getElementById("courseCredits").value),
                    type: document.getElementById("courseType").value,
                    day: document.getElementById("courseDay").value,
                    period: start + "-" + end,
                    classroom: document.getElementById("courseClassroom").value.trim(),
                    students: Number(document.getElementById("courseStudents").value) || 0,
                    summary: document.getElementById("courseSummary").value.trim(),
                    restriction: document.getElementById("courseRestriction").value.trim()
                };
                const editId = document.getElementById("courseEditId").value;
                if (editId) {
                    const id = Number(editId);
                    adminCourses = adminCourses.map(function (c) {
                        return c.id === id ? Object.assign({}, c, payload) : c;
                    });
                    showToast("課程已更新", "success");
                } else {
                    payload.id = nextCourseId++;
                    payload.serialNo = String(10675100 + payload.id);
                    adminCourses.unshift(payload);
                    showToast("課程已新增", "success");
                }
                saveCourses(adminCourses);
                closeModal("courseModal");
                filterAdminCourses();
            });
        }

        filterAdminCourses();

        /* ----- UC-12 匯入課程 ----- */
        let importPreviewRows = [];
        let importPage = 1;
        const importPageSize = 5;

        const importFile = document.getElementById("importFile");
        const importFileName = document.getElementById("importFileName");
        const importPreviewCard = document.getElementById("importPreviewCard");

        if (importFile) {
            importFile.addEventListener("change", function () {
                const file = importFile.files && importFile.files[0];
                if (importFileName) {
                    importFileName.textContent = file ? file.name : "尚未選擇檔案";
                }
            });
        }

        const downloadTemplate = document.getElementById("downloadTemplate");
        if (downloadTemplate) {
            downloadTemplate.addEventListener("click", function () {
                const header = "課號,課程名稱,開課系所,開課班級,授課教師,學分,必選修,星期,節次,教室,修課人數\n";
                const sample = "3102,系統分析與設計,資訊管理系,資四三A,連中岳,3,必修,二,5-7,F601,45\n";
                const blob = new Blob(["\uFEFF" + header + sample], { type: "text/csv;charset=utf-8;" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "課程匯入範本.csv";
                a.click();
                URL.revokeObjectURL(url);
                showToast("已下載範本檔", "success");
            });
        }

        function validateImportRow(rowObj, rowNum, semester) {
            const errors = [];
            if (!rowObj.code) errors.push("課號未填寫");
            if (!rowObj.name) errors.push("課程名稱未填寫");
            if (rowObj.credits === "" || isNaN(Number(rowObj.credits))) errors.push("學分未填寫");
            if (!rowObj.period || !/^\d+(-\d+)?$/.test(rowObj.period)) {
                errors.push("節次格式錯誤");
            } else {
                const parts = rowObj.period.split("-").map(Number);
                if (parts.length === 2 && parts[1] < parts[0]) {
                    errors.push("節次格式錯誤");
                }
            }

            if (errors.length > 0) {
                return Object.assign({}, rowObj, {
                    rowNum: rowNum,
                    status: "error",
                    message: "× " + errors.join("、")
                });
            }

            const existing = adminCourses.find(c => c.code === rowObj.code && c.semester === semester);
            return Object.assign({}, rowObj, {
                rowNum: rowNum,
                status: existing ? "update" : "new",
                message: existing ? `更新（人數 ${existing.students}→${rowObj.students}）` : "新增"
            });
        }

        function renderImportPreview() {
            const body = document.getElementById("importPreviewBody");
            if (!body) return;

            const okCount = importPreviewRows.filter(r => r.status !== "error").length;
            const errCount = importPreviewRows.filter(r => r.status === "error").length;

            const summaryTitle = document.getElementById("importPreviewSummaryTitle");
            if (summaryTitle) {
                summaryTitle.textContent = `匯入預覽：共 ${importPreviewRows.length} 筆，可匯入 ${okCount} 筆，錯誤 ${errCount} 筆`;
            }

            const confirmBtn = document.getElementById("confirmImport");
            if (confirmBtn) {
                confirmBtn.textContent = `確認匯入 ${okCount} 筆`;
            }

            const errNotice = document.getElementById("importErrorNotice");
            if (errNotice) {
                if (errCount > 0) {
                    errNotice.hidden = false;
                    errNotice.textContent = `⚠ 有 ${errCount} 筆錯誤資料將略過不匯入，可修正後重新上傳，或直接匯入其餘 ${okCount} 筆。`;
                } else {
                    errNotice.hidden = true;
                }
            }

            const totalPages = Math.max(1, Math.ceil(importPreviewRows.length / importPageSize));
            importPage = Math.min(importPage, totalPages);
            const start = (importPage - 1) * importPageSize;
            const pageRows = importPreviewRows.slice(start, start + importPageSize);

            body.innerHTML = pageRows.map(function (row) {
                const isErr = row.status === "error";
                const dayShort = (row.day || "").replace("星期", "");
                return (
                    `<tr class="${isErr ? "row-error" : ""}">` +
                    `<td>${row.rowNum}</td>` +
                    `<td>${row.code || "—"}</td>` +
                    `<td>${row.name || "—"}</td>` +
                    `<td>${row.className || "—"}</td>` +
                    `<td>${row.teacher || "—"}</td>` +
                    `<td>${row.credits !== "" && row.credits != null ? row.credits : "空白"}</td>` +
                    `<td>${row.type || "—"}</td>` +
                    `<td>${dayShort} ${row.period || ""}</td>` +
                    `<td>${row.classroom || "—"}</td>` +
                    `<td><strong>${row.message}</strong></td>` +
                    `</tr>`
                );
            }).join("");

            const info = document.getElementById("importPaginationInfo");
            if (info) info.textContent = `第 ${importPage} / ${totalPages} 頁，每頁 5 筆`;

            const prev = document.getElementById("importPrevPage");
            const next = document.getElementById("importNextPage");
            if (prev) prev.disabled = importPage === 1;
            if (next) next.disabled = importPage === totalPages;

            const pageBtns = document.getElementById("importPageButtons");
            if (pageBtns) {
                pageBtns.innerHTML = "";
                for (let p = 1; p <= totalPages; p++) {
                    const b = document.createElement("button");
                    b.type = "button";
                    b.className = "page-number" + (p === importPage ? " active" : "");
                    b.textContent = String(p);
                    b.addEventListener("click", function () {
                        importPage = p;
                        renderImportPreview();
                    });
                    pageBtns.appendChild(b);
                }
            }
        }

        const importPrevPage = document.getElementById("importPrevPage");
        const importNextPage = document.getElementById("importNextPage");
        if (importPrevPage) {
            importPrevPage.addEventListener("click", function () {
                if (importPage > 1) { importPage--; renderImportPreview(); }
            });
        }
        if (importNextPage) {
            importNextPage.addEventListener("click", function () {
                const totalPages = Math.max(1, Math.ceil(importPreviewRows.length / importPageSize));
                if (importPage < totalPages) { importPage++; renderImportPreview(); }
            });
        }

        const previewImport = document.getElementById("previewImport");
        if (previewImport) {
            previewImport.addEventListener("click", function () {
                const file = importFile && importFile.files && importFile.files[0];
                if (!file) {
                    showToast("請先選擇課程資料檔", "error");
                    return;
                }
                if (file.size > 5 * 1024 * 1024) {
                    showToast("檔案超過 5 MB 上限", "error");
                    return;
                }

                const semester = document.getElementById("importSemester").value;

                if (file.name.toLowerCase().endsWith(".csv")) {
                    const reader = new FileReader();
                    reader.onload = function (e) {
                        const text = (e.target.result || "").replace(/^\uFEFF/, "");
                        const lines = text.split(/\r?\n/).filter(l => l.trim() !== "");
                        if (lines.length < 2) {
                            showToast("檔案內容為空或缺少資料列", "error");
                            return;
                        }
                        const expectedHeader = "課號,課程名稱,開課系所,開課班級,授課教師,學分,必選修,星期,節次,教室,修課人數";
                        const actualHeader = lines[0].split(",").map(s => s.trim()).join(",");
                        if (actualHeader !== expectedHeader) {
                            showToast("第一列欄位名稱不符規定，請下載範本檔確認格式", "error");
                            return;
                        }

                        importPreviewRows = lines.slice(1).map((line, idx) => {
                            const cols = line.split(",").map(s => s.trim());
                            const dayRaw = cols[7] || "";
                            const dayNorm = dayRaw && !dayRaw.startsWith("星期") ? "星期" + dayRaw : dayRaw;
                            return validateImportRow({
                                code: cols[0] || "",
                                name: cols[1] || "",
                                department: cols[2] || "資訊管理系",
                                className: cols[3] || "",
                                teacher: cols[4] || "",
                                credits: cols[5] !== undefined ? cols[5] : "",
                                type: cols[6] || "選修",
                                day: dayNorm || "星期一",
                                period: cols[8] || "",
                                classroom: cols[9] || "",
                                students: Number(cols[10]) || 0
                            }, idx + 2, semester);
                        });

                        importPage = 1;
                        renderImportPreview();
                        if (importPreviewCard) importPreviewCard.hidden = false;
                        showToast("已完成 CSV 檔案檢查與匯入預覽", "success");
                    };
                    reader.readAsText(file, "UTF-8");
                } else {
                    const demoRaw = [
                        { code: "1101", name: "企業概論", department: "資訊管理系", className: "資四一A", teacher: "陳巧珊", credits: 3, type: "必修", day: "星期三", period: "2-4", classroom: "F607", students: 45 },
                        { code: "3102", name: "系統分析與設計", department: "資訊管理系", className: "資四三A", teacher: "連中岳", credits: 3, type: "必修", day: "星期二", period: "5-7", classroom: "F601", students: 50 },
                        { code: "3215", name: "資料庫管理", department: "資訊管理系", className: "資四三A", teacher: "王○明", credits: 3, type: "必修", day: "星期四", period: "8-5", classroom: "F601", students: 40 },
                        { code: "4203", name: "進階網路程式設計", department: "資訊管理系", className: "資日四33", teacher: "蔡坤孝", credits: "", type: "選修", day: "星期一", period: "5-7", classroom: "F601", students: 30 }
                    ];
                    importPreviewRows = demoRaw.map((r, i) => validateImportRow(r, i + 2, semester));
                    importPage = 1;
                    renderImportPreview();
                    if (importPreviewCard) importPreviewCard.hidden = false;
                    showToast("已產生 Excel 匯入預覽", "success");
                }
            });
        }

        const cancelImport = document.getElementById("cancelImport");
        if (cancelImport) {
            cancelImport.addEventListener("click", function () {
                importPreviewRows = [];
                if (importPreviewCard) importPreviewCard.hidden = true;
            });
        }

        const confirmImport = document.getElementById("confirmImport");
        if (confirmImport) {
            confirmImport.addEventListener("click", function () {
                const mode = document.getElementById("importMode").value;
                const semester = document.getElementById("importSemester").value;
                const validRows = importPreviewRows.filter(r => r.status !== "error");
                const skippedCount = importPreviewRows.length - validRows.length;

                if (validRows.length === 0) {
                    showToast("沒有可匯入的正確資料", "error");
                    return;
                }
                if (mode === "replace") {
                    adminCourses = adminCourses.filter(c => c.semester !== semester);
                }
                validRows.forEach(function (row) {
                    const existing = adminCourses.find(c => c.code === row.code && c.semester === semester);
                    if (existing) {
                        Object.assign(existing, {
                            name: row.name,
                            department: row.department,
                            className: row.className,
                            teacher: row.teacher,
                            credits: Number(row.credits),
                            type: row.type,
                            day: row.day,
                            period: row.period,
                            classroom: row.classroom,
                            students: Number(row.students) || 0
                        });
                    } else {
                        const newId = nextCourseId++;
                        adminCourses.unshift({
                            id: newId,
                            serialNo: String(10675100 + newId),
                            code: row.code,
                            semester: semester,
                            department: row.department || "資訊管理系",
                            grade: "三年級",
                            program: "大學部",
                            name: row.name,
                            teacher: row.teacher,
                            className: row.className,
                            credits: Number(row.credits) || 0,
                            type: row.type || "選修",
                            day: row.day || "星期一",
                            period: row.period || "1-2",
                            classroom: row.classroom || "F601",
                            students: Number(row.students) || 0,
                            summary: "",
                            restriction: ""
                        });
                    }
                });

                saveCourses(adminCourses);
                importPreviewRows = [];
                if (importPreviewCard) importPreviewCard.hidden = true;
                filterAdminCourses();
                showToast(`匯入完成：成功 ${validRows.length} 筆，略過 ${skippedCount} 筆`, "success");
            });
        }

        /* ----- UC-16 ~ UC-20 帳號管理 ----- */
        let users = loadUsers();
        let nextUserId = users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
        let filteredUsers = users.slice();
        let userPage = 1;
        const userPageSize = 5;

        const userTableBody = document.getElementById("userTableBody");

        function roleLabel(role) {
            return role === "admin" ? "管理者" : "學生";
        }

        function renderUsers() {
            if (!userTableBody) return;
            const totalPages = Math.max(1, Math.ceil(filteredUsers.length / userPageSize));
            userPage = Math.min(userPage, totalPages);
            const start = (userPage - 1) * userPageSize;
            const pageRows = filteredUsers.slice(start, start + userPageSize);

            if (pageRows.length === 0) {
                userTableBody.innerHTML =
                    '<tr><td colspan="8" class="empty-result">查無符合條件的帳號</td></tr>';
            } else {
                userTableBody.innerHTML = pageRows.map(function (u) {
                    const statusBadge = u.status === "active"
                        ? '<span class="status-badge is-ok">啟用</span>'
                        : '<span class="status-badge is-conflict">停用</span>';
                    const toggleLabel = u.status === "active" ? "停用" : "啟用";
                    const toggleClass = u.status === "active" ? "is-danger" : "";
                    return (
                        '<tr class="' + (u.status === "disabled" ? "row-disabled" : "") + '">' +
                        "<td>" + u.account + "</td>" +
                        "<td>" + u.name + "</td>" +
                        "<td>" + roleLabel(u.role) + "</td>" +
                        "<td>" + (u.role === "admin" ? "—" : (u.department || "—")) + "</td>" +
                        "<td>" + u.email + "</td>" +
                        "<td>" + statusBadge + "</td>" +
                        "<td>" + (u.lastLogin || "—") + "</td>" +
                        "<td>" +
                        '<button type="button" class="small-button edit-user-btn" data-id="' + u.id + '">修改</button> ' +
                        '<button type="button" class="small-button reset-pwd-btn" data-id="' + u.id + '">重設密碼</button> ' +
                        '<button type="button" class="small-button ' + toggleClass + ' toggle-user-btn" data-id="' + u.id + '">' + toggleLabel + "</button>" +
                        "</td>" +
                        "</tr>"
                    );
                }).join("");
            }

            const countEl = document.getElementById("userAccountCount");
            if (countEl) countEl.textContent = "帳號列表：共 " + filteredUsers.length + " 筆";
            const info = document.getElementById("userPaginationInfo");
            if (info) info.textContent = "第 " + userPage + " / " + totalPages + " 頁，每頁 5 筆";

            const prev = document.getElementById("userPrevPage");
            const next = document.getElementById("userNextPage");
            if (prev) prev.disabled = userPage === 1;
            if (next) next.disabled = userPage === totalPages;

            const buttons = document.getElementById("userPageButtons");
            if (buttons) {
                buttons.innerHTML = "";
                for (let page = 1; page <= totalPages; page++) {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.className = "page-number" + (page === userPage ? " active" : "");
                    button.textContent = String(page);
                    button.addEventListener("click", function () {
                        userPage = page;
                        renderUsers();
                    });
                    buttons.appendChild(button);
                }
            }
        }

        function filterUsers() {
            const role = (document.getElementById("userFilterRole") || {}).value || "";
            const status = (document.getElementById("userFilterStatus") || {}).value || "";
            const keyword = ((document.getElementById("userFilterKeyword") || {}).value || "").trim().toLowerCase();
            filteredUsers = users.filter(function (u) {
                if (role && u.role !== role) return false;
                if (status && u.status !== status) return false;
                if (keyword) {
                    const hay = (u.account + " " + u.name + " " + u.email).toLowerCase();
                    if (hay.indexOf(keyword) === -1) return false;
                }
                return true;
            });
            userPage = 1;
            renderUsers();
        }

        const searchUsers = document.getElementById("searchUsers");
        if (searchUsers) searchUsers.addEventListener("click", filterUsers);
        const clearUserSearch = document.getElementById("clearUserSearch");
        if (clearUserSearch) {
            clearUserSearch.addEventListener("click", function () {
                ["userFilterRole", "userFilterStatus", "userFilterKeyword"].forEach(function (id) {
                    const el = document.getElementById(id);
                    if (el) el.value = "";
                });
                filterUsers();
            });
        }
        const userPrev = document.getElementById("userPrevPage");
        const userNext = document.getElementById("userNextPage");
        if (userPrev) {
            userPrev.addEventListener("click", function () {
                if (userPage > 1) { userPage -= 1; renderUsers(); }
            });
        }
        if (userNext) {
            userNext.addEventListener("click", function () {
                const totalPages = Math.max(1, Math.ceil(filteredUsers.length / userPageSize));
                if (userPage < totalPages) { userPage += 1; renderUsers(); }
            });
        }

        function fillUserForm(user) {
            document.getElementById("userEditId").value = user ? String(user.id) : "";
            document.getElementById("userAccount").value = user ? user.account : "";
            document.getElementById("userAccount").readOnly = !!user;
            document.getElementById("userName").value = user ? user.name : "";
            document.getElementById("userRole").value = user ? user.role : "student";
            document.getElementById("userDepartment").value = user ? (user.department || "") : "";
            document.getElementById("userEmail").value = user ? user.email : "";
            document.getElementById("userStatus").value = user ? user.status : "active";
            const pwdGroup = document.getElementById("userPasswordGroup");
            const pwd = document.getElementById("userPassword");
            if (user) {
                if (pwdGroup) pwdGroup.style.display = "none";
                if (pwd) { pwd.required = false; pwd.value = ""; }
            } else {
                if (pwdGroup) pwdGroup.style.display = "";
                if (pwd) { pwd.required = true; pwd.value = ""; }
            }
        }

        const openAddUser = document.getElementById("openAddUser");
        if (openAddUser) {
            openAddUser.addEventListener("click", function () {
                document.getElementById("userModalTitle").textContent = "新增帳號";
                fillUserForm(null);
                openModal("userModal");
            });
        }

        if (userTableBody) {
            userTableBody.addEventListener("click", function (event) {
                const editBtn = event.target.closest(".edit-user-btn");
                const resetBtn = event.target.closest(".reset-pwd-btn");
                const toggleBtn = event.target.closest(".toggle-user-btn");
                if (editBtn) {
                    const id = Number(editBtn.dataset.id);
                    const user = users.find(u => u.id === id);
                    if (!user) return;
                    document.getElementById("userModalTitle").textContent = "修改帳號";
                    fillUserForm(user);
                    openModal("userModal");
                }
                if (resetBtn) {
                    const id = Number(resetBtn.dataset.id);
                    const user = users.find(u => u.id === id);
                    if (!user) return;
                    if (!confirm(`確定要重設「${user.name} (${user.account})」的密碼嗎？`)) return;
                    const defaultNewPwd = "Ntunhs1234";
                    user.password = defaultNewPwd;
                    saveUsers(users);
                    showToast(`已將「${user.name}」的密碼重設為 ${defaultNewPwd}`, "success");
                }
                if (toggleBtn) {
                    const id = Number(toggleBtn.dataset.id);
                    users = users.map(u => {
                        if (u.id !== id) return u;
                        return Object.assign({}, u, {
                            status: u.status === "active" ? "disabled" : "active"
                        });
                    });
                    saveUsers(users);
                    filterUsers();
                    showToast("帳號狀態已更新", "success");
                }
            });
        }

        const userForm = document.getElementById("userForm");
        if (userForm) {
            userForm.addEventListener("submit", function (event) {
                event.preventDefault();
                const editId = document.getElementById("userEditId").value;
                const account = document.getElementById("userAccount").value.trim();
                const name = document.getElementById("userName").value.trim();
                const role = document.getElementById("userRole").value;
                const department = document.getElementById("userDepartment").value.trim();
                const email = document.getElementById("userEmail").value.trim();
                const status = document.getElementById("userStatus").value;
                const password = document.getElementById("userPassword").value;

                if (!editId) {
                    if (users.some(u => u.account === account)) {
                        showToast("帳號已存在", "error");
                        return;
                    }
                    if (!isValidPassword(password)) {
                        showToast("初始密碼長度須為 8-20 碼，且包含英文字母及數字", "error");
                        return;
                    }
                    users.unshift({
                        id: nextUserId++,
                        account: account,
                        name: name,
                        role: role,
                        department: department,
                        className: role === "student" ? "資四三A" : "",
                        system: role === "student" ? "四年制大學部" : "",
                        permissions: role === "admin" ? "課程、匯入、帳號" : "",
                        createdDate: "2026/08/01",
                        extension: role === "admin" ? "2001" : "",
                        email: email,
                        password: password,
                        status: status,
                        lastLogin: "—"
                    });
                    showToast("帳號已新增", "success");
                } else {
                    const id = Number(editId);
                    users = users.map(u => {
                        if (u.id !== id) return u;
                        return Object.assign({}, u, {
                            name: name,
                            role: role,
                            department: department,
                            email: email,
                            status: status
                        });
                    });
                    showToast("帳號已更新", "success");
                }
                saveUsers(users);
                closeModal("userModal");
                filterUsers();
            });
        }

        renderUsers();

        /* ----- UC-10、UC-21 管理者個人帳號 ----- */
        if (currentAdmin) {
            const setTxt = (id, val) => {
                const el = document.getElementById(id);
                if (el && val) el.textContent = val;
            };
            setTxt("adminAccountId", currentAdmin.account);
            setTxt("adminName", currentAdmin.name);
            setTxt("adminPermissions", currentAdmin.permissions || "課程、匯入、帳號");
            setTxt("adminCreatedDate", currentAdmin.createdDate || "2026/08/01");
            const emailEl = document.getElementById("editAdminEmail");
            const extEl = document.getElementById("editAdminExtension");
            if (emailEl && currentAdmin.email) emailEl.value = currentAdmin.email;
            if (extEl && currentAdmin.extension) extEl.value = currentAdmin.extension;
        }

        const editAdminAccountForm = document.getElementById("editAdminAccountForm");
        if (editAdminAccountForm) {
            editAdminAccountForm.addEventListener("submit", function (event) {
                event.preventDefault();
                const newEmail = document.getElementById("editAdminEmail").value.trim();
                const newExt = document.getElementById("editAdminExtension").value.trim();
                const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

                if (!emailRegex.test(newEmail)) {
                    showToast("電子郵件格式錯誤，請重新輸入", "error");
                    return;
                }
                if (!/^\d{2,10}$/.test(newExt)) {
                    showToast("分機號碼格式錯誤（須為數字）", "error");
                    return;
                }

                if (currentAdmin) {
                    currentAdmin.email = newEmail;
                    currentAdmin.extension = newExt;
                    sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(currentAdmin));
                    const idx = users.findIndex(u => u.account === currentAdmin.account);
                    if (idx !== -1) {
                        users[idx].email = newEmail;
                        users[idx].extension = newExt;
                        saveUsers(users);
                        filterUsers();
                    }
                }
                showToast("聯絡資料（電子郵件與分機）已儲存更新！", "success");
            });
        }

        const changeAdminPasswordForm = document.getElementById("changeAdminPasswordForm");
        if (changeAdminPasswordForm) {
            changeAdminPasswordForm.addEventListener("submit", function (event) {
                event.preventDefault();
                const current = document.getElementById("adminCurrentPassword").value;
                const next = document.getElementById("adminNewPassword").value;
                const confirm = document.getElementById("adminConfirmPassword").value;

                const expectedOld = (currentAdmin && currentAdmin.password) ? currentAdmin.password : "admin1234";
                if (current !== expectedOld) {
                    showToast("目前密碼輸入錯誤", "error");
                    return;
                }
                if (!isValidPassword(next)) {
                    showToast("新密碼長度須為 8-20 碼，且包含英文字母及數字", "error");
                    return;
                }
                if (next === current) {
                    showToast("新密碼不可與目前密碼相同", "error");
                    return;
                }
                if (next !== confirm) {
                    showToast("兩次輸入的新密碼不一致", "error");
                    return;
                }

                if (currentAdmin) {
                    currentAdmin.password = next;
                    sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(currentAdmin));
                    const idx = users.findIndex(u => u.account === currentAdmin.account);
                    if (idx !== -1) {
                        users[idx].password = next;
                        saveUsers(users);
                    }
                }
                changeAdminPasswordForm.reset();
                showToast("密碼更新成功！", "success");
            });
        }
    }

});
