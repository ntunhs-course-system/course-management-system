/**
 * 北護課程查詢系統 — 前端互動（已串接真實後端 API）
 *
 * 依賴：frontend/js/api.js（window.CourseAPI）
 * 後端：Express + cookie session，請用 http://localhost:3000 開啟頁面
 * （不要直接用 file:// 開 HTML，否則 cookie / API 都會失敗）
 */
document.addEventListener("DOMContentLoaded", function () {
  "use strict";

  if (!window.CourseAPI) {
    console.error("找不到 CourseAPI，請確認已載入 js/api.js");
    return;
  }

  const API = window.CourseAPI;

  // ---------- 共用工具 ----------

  function showToast(message, type) {
    let box = document.getElementById("toastBox");
    if (!box) {
      box = document.createElement("div");
      box.id = "toastBox";
      box.style.cssText =
        "position:fixed;right:20px;bottom:20px;z-index:9999;display:flex;flex-direction:column;gap:8px;";
      document.body.appendChild(box);
    }
    const el = document.createElement("div");
    el.textContent = message;
    el.style.cssText =
      "padding:10px 14px;border-radius:8px;color:#fff;background:" +
      (type === "error" ? "#dc2626" : type === "success" ? "#16a34a" : "#334155") +
      ";box-shadow:0 4px 12px rgba(0,0,0,.15);max-width:320px;font-size:14px;";
    box.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 3200);
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /** 把「星期一」轉成 API 用的 weekday 1～7 */
  function dayLabelToWeekday(label) {
    const map = {
      "星期一": 1, "星期二": 2, "星期三": 3, "星期四": 4,
      "星期五": 5, "星期六": 6, "星期日": 7,
      "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "日": 7
    };
    return map[String(label || "").trim()] || "";
  }

  /** 前端驗證碼（純 UX，真正安全靠後端） */
  function bindCaptcha() {
    const captchaCode = document.getElementById("captchaCode");
    const refreshCaptcha = document.getElementById("refreshCaptcha");
    const captchaInput = document.getElementById("captcha");
    function generate() {
      if (!captchaCode) return;
      captchaCode.textContent = String(Math.floor(1000 + Math.random() * 9000));
    }
    generate();
    if (refreshCaptcha) {
      refreshCaptcha.addEventListener("click", function () {
        generate();
        if (captchaInput) captchaInput.value = "";
      });
    }
    return { generate: generate, getCode: function () { return captchaCode ? captchaCode.textContent : ""; } };
  }

  document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const modal = document.getElementById(btn.getAttribute("data-close-modal"));
      if (modal) modal.classList.remove("is-open");
    });
  });

  // ============================================================
  // 一、登入頁（index.html）
  // ============================================================
  const loginForm = document.getElementById("loginForm");
  if (loginForm) {
    const captcha = bindCaptcha();
    const loginMessage = document.getElementById("loginMessage");
    const rememberAccount = document.getElementById("rememberAccount");
    const accountInput = document.getElementById("account");
    const passwordInput = document.getElementById("password");
    const captchaInput = document.getElementById("captcha");

    // 記住帳號（只記帳號，不記密碼）
    if (accountInput && rememberAccount) {
      const saved = localStorage.getItem("savedAccount");
      if (saved) {
        accountInput.value = saved;
        rememberAccount.checked = true;
      }
    }

    // 若已有有效 session，直接導向對應頁面
    API.me()
      .then(function (user) {
        if (user.role === "admin") window.location.href = "admin.html";
        else window.location.href = "student.html";
      })
      .catch(function () {
        /* 未登入，留在登入頁 */
      });

    loginForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      const username = (accountInput.value || "").trim();
      const password = passwordInput.value || "";
      const captchaVal = (captchaInput.value || "").trim();

      loginMessage.style.color = "#dc2626";

      if (!username) { loginMessage.textContent = "請輸入帳號"; return; }
      if (!password) { loginMessage.textContent = "請輸入密碼"; return; }
      if (!captchaVal) { loginMessage.textContent = "請輸入驗證碼"; return; }
      if (captchaVal !== captcha.getCode()) {
        loginMessage.textContent = "驗證碼錯誤，請重新輸入";
        captcha.generate();
        captchaInput.value = "";
        return;
      }

      try {
        loginMessage.style.color = "#64748b";
        loginMessage.textContent = "登入中…";
        const user = await API.login(username, password);

        if (rememberAccount && rememberAccount.checked) {
          localStorage.setItem("savedAccount", username);
        } else {
          localStorage.removeItem("savedAccount");
        }

        loginMessage.style.color = "#16a34a";
        if (user.must_change_password) {
          loginMessage.textContent = "登入成功，請先變更密碼…";
        } else {
          loginMessage.textContent = "登入成功，正在進入系統…";
        }

        setTimeout(function () {
          if (user.role === "admin") window.location.href = "admin.html";
          else window.location.href = "student.html";
        }, 400);
      } catch (err) {
        captcha.generate();
        if (captchaInput) captchaInput.value = "";
        loginMessage.style.color = "#dc2626";
        if (err && err.code === "ACCOUNT_LOCKED") {
          const sec = (err.extra && err.extra.retry_after) || 900;
          loginMessage.textContent = "嘗試次數過多，請 " + Math.ceil(sec / 60) + " 分鐘後再試";
        } else if (err && err.code === "TOO_MANY_REQUESTS") {
          loginMessage.textContent = "請求過於頻繁，請稍後再試";
        } else if (err && err.code === "INVALID_CREDENTIALS") {
          loginMessage.textContent = "帳號或密碼錯誤";
        } else if (err && err.code === "NETWORK_ERROR") {
          loginMessage.textContent = "無法連線伺服器，請確認已啟動後端（npm run dev）";
        } else {
          loginMessage.textContent = (err && err.message) || "登入失敗";
        }
      }
    });

    // 忘記密碼：後端沒有公開重設，提示找管理者
    const forgotPassword = document.getElementById("forgotPassword");
    if (forgotPassword) {
      forgotPassword.addEventListener("click", function (e) {
        e.preventDefault();
        alert("請聯繫系統管理者重設密碼。管理者可在「帳號管理」為您重設臨時密碼。");
      });
    }
  }

  // ============================================================
  // 二、學生端（student.html）
  // ============================================================
  const courseTableBody = document.getElementById("courseTableBody");
  const isStudentPage =
    courseTableBody && !document.body.classList.contains("admin-page");

  if (isStudentPage) {
    let currentUser = null;
    let wishlistIds = new Set();
    let wishlistCredits = { required: 0, elective: 0, total: 0, in_range: false };
    const selectedCompareIds = new Set();
    const maxCompareCourses = 5;

    let currentPage = 1;
    const pageSize = 10;
    let lastSearchTotal = 0;
    let lastSearchItems = [];

    // 閒置 15 分鐘自動登出（前端 UX；真正 session 由後端 2 小時控管）
    (function idleLogout() {
      const IDLE_LIMIT_MS = 15 * 60 * 1000;
      let timer = null;
      function reset() {
        clearTimeout(timer);
        timer = setTimeout(async function () {
          try { await API.logout(); } catch (e) {}
          alert("您已閒置超過時間上限，系統已自動登出，請重新登入。");
          window.location.href = "index.html";
        }, IDLE_LIMIT_MS);
      }
      ["mousemove", "mousedown", "keydown", "scroll", "touchstart"].forEach(function (evt) {
        document.addEventListener(evt, reset, { passive: true });
      });
      reset();
    })();

    async function ensureLogin() {
      try {
        currentUser = await API.me();
        const topbar = document.getElementById("topbarStudentInfo");
        if (topbar) {
          topbar.textContent = currentUser.username + "（" + (currentUser.role === "admin" ? "管理者" : "學生") + "）";
        }
        if (currentUser.role === "admin") {
          // 管理者誤入學生頁 → 導去管理頁
          window.location.href = "admin.html";
          return false;
        }
        return true;
      } catch (e) {
        window.location.href = "index.html";
        return false;
      }
    }

    function updateSidebarCredits() {
      const text = document.getElementById("sidebarCreditsText");
      const bar = document.getElementById("sidebarCreditsBar");
      const hint = document.getElementById("sidebarCreditsHint");
      const total = wishlistCredits.total || 0;
      if (text) text.textContent = total + " / 25";
      if (bar) bar.style.width = Math.min(100, (total / 25) * 100) + "%";
      if (hint) {
        if (total < 9) hint.textContent = "目前學分偏低，建議至少 9 學分";
        else if (total > 25) hint.textContent = "已超過 25 學分上限";
        else hint.textContent = "學分範圍正常（9～25）";
      }
      const badge = document.querySelector('.menu-item[data-target="course-schedule"] .menu-badge');
      if (badge) badge.textContent = String(wishlistIds.size);
    }

    async function refreshWishlist() {
      const data = await API.getWishlist();
      wishlistIds = new Set(data.items.map(function (c) { return c.id; }));
      wishlistCredits = data.credits;
      updateSidebarCredits();
      return data;
    }

    // 選單切換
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
      menuItems.forEach(function (m) { m.classList.remove("active"); });
      contentSections.forEach(function (s) { s.classList.remove("active"); });
      const activeMenu = document.querySelector('.menu-item[data-target="' + targetId + '"]');
      if (activeMenu) activeMenu.classList.add("active");
      targetSection.classList.add("active");
      const name = pageNames[targetId] || "學生功能";
      if (pageTitle) pageTitle.textContent = name;
      if (pageBreadcrumb) pageBreadcrumb.textContent = "學生端 / " + name;
    }

    menuItems.forEach(function (item) {
      item.addEventListener("click", function () {
        const target = item.dataset.target;
        switchPage(target);
        if (target === "course-compare") renderCompareCourses();
        if (target === "course-schedule") renderSchedule();
      });
    });

    const studentLogout = document.getElementById("studentLogout");
    if (studentLogout) {
      studentLogout.addEventListener("click", async function (e) {
        e.preventDefault();
        if (!confirm("確定要登出系統嗎？")) return;
        try { await API.logout(); } catch (err) {}
        window.location.href = "index.html";
      });
    }

    // ----- 課程查詢 -----
    async function fillSemesterAndDept() {
      const semesterSelect = document.getElementById("filterSemester");
      const departmentSelect = document.getElementById("filterDepartment");
      try {
        const semesters = await API.getSemesters();
        if (semesterSelect) {
          semesterSelect.innerHTML = "";
          (semesters.length ? semesters : ["115-1"]).forEach(function (s) {
            const opt = document.createElement("option");
            opt.value = s;
            opt.textContent = s;
            semesterSelect.appendChild(opt);
          });
        }
        const sem = semesterSelect ? semesterSelect.value : "115-1";
        const depts = await API.getDepartments(sem);
        if (departmentSelect) {
          const keep = departmentSelect.value;
          departmentSelect.innerHTML = '<option value="">全部系所</option>';
          depts.forEach(function (d) {
            const opt = document.createElement("option");
            opt.value = d;
            opt.textContent = d;
            departmentSelect.appendChild(opt);
          });
          if (keep) departmentSelect.value = keep;
        }
      } catch (e) {
        showToast((e && e.message) || "載入學期/系所失敗", "error");
      }
    }

    function collectSearchParams() {
      // 將表單值整理成後端可接受的 query；「全部／空」不帶參數，避免 VALIDATION_ERROR 或查無資料
      const semester = (document.getElementById("filterSemester") || {}).value || "115-1";
      const department = (document.getElementById("filterDepartment") || {}).value || "";
      const gradeRaw = (document.getElementById("filterGrade") || {}).value || "";
      const type = (document.getElementById("filterType") || {}).value || "";
      const program = (document.getElementById("filterProgram") || {}).value || "";
      const day = (document.getElementById("filterDay") || {}).value || "";
      const keyword = ((document.getElementById("filterKeyword") || {}).value || "").trim();

      // 相容舊 HTML 的中文「全部*」與「一年級」等 value
      const isAll = function (v) {
        return !v || v === "全部" || v.indexOf("全部") === 0;
      };
      const GRADE_MAP = {
        "一年級": "1", "二年級": "2", "三年級": "3", "四年級": "4",
        "五年級": "5", "六年級": "6", "七年級": "7"
      };
      let grade = gradeRaw;
      if (GRADE_MAP[grade]) grade = GRADE_MAP[grade];
      if (isAll(grade) || !/^\d+$/.test(String(grade))) grade = "";

      const params = { semester: semester, page: currentPage, page_size: pageSize };
      if (!isAll(department)) params.department = department;
      if (grade) params.grade = grade;
      if (!isAll(type) && (type === "必修" || type === "選修")) params.course_type = type;
      if (!isAll(program)) params.division = program;
      const weekday = dayLabelToWeekday(day);
      if (weekday) params.weekday = weekday;
      if (keyword) params.keyword = keyword;
      return params;
    }

    function renderCourses() {
      const resultCount = document.getElementById("resultCount");
      const paginationInfo = document.getElementById("paginationInfo");
      const pageButtons = document.getElementById("pageButtons");
      const prevPage = document.getElementById("prevPage");
      const nextPage = document.getElementById("nextPage");
      const totalPages = Math.max(1, Math.ceil(lastSearchTotal / pageSize));

      courseTableBody.innerHTML = "";
      if (!lastSearchItems.length) {
        courseTableBody.innerHTML =
          '<tr><td colspan="11" class="empty-result">查無符合條件的課程</td></tr>';
      } else {
        lastSearchItems.forEach(function (course) {
          const row = document.createElement("tr");
          const inSchedule = wishlistIds.has(course.id);
          const hasRestriction = course.restriction && course.restriction !== "無";
          const timeShow = course.timeText || ((course.day || "").replace("星期", "") + " " + (course.period || ""));
          row.innerHTML =
            '<td><input type="checkbox" class="compare-checkbox" value="' + escapeHtml(course.id) + '" ' +
            (selectedCompareIds.has(course.id) ? "checked" : "") +
            ' aria-label="選擇比較"></td>' +
            '<td><button type="button" class="course-name-btn" data-course-id="' + escapeHtml(course.id) + '">' +
            escapeHtml(course.name) + "</button></td>" +
            "<td>" + escapeHtml(course.teacher) + "</td>" +
            "<td>" + escapeHtml(course.className) + "</td>" +
            "<td>" + escapeHtml(course.credits) + "</td>" +
            "<td>" + escapeHtml(course.type) + "</td>" +
            "<td>" + escapeHtml(timeShow) + "</td>" +
            "<td>" + escapeHtml(course.classroom) + "</td>" +
            "<td>" + escapeHtml(course.students) + "</td>" +
            '<td><span class="restriction-pill' + (hasRestriction ? "" : " is-none") + '" title="' +
            escapeHtml(course.restriction) + '">' + escapeHtml(course.restriction || "無") + "</span></td>" +
            '<td><button type="button" class="small-button add-course-button' +
            (inSchedule ? " is-selected" : "") +
            '" data-course-id="' + escapeHtml(course.id) + '">' +
            (inSchedule ? "移除預選" : "加入預選") + "</button></td>";
          courseTableBody.appendChild(row);
        });
      }

      if (resultCount) resultCount.textContent = "查詢結果：共 " + lastSearchTotal + " 筆";
      if (paginationInfo) paginationInfo.textContent = "第 " + currentPage + " / " + totalPages + " 頁";
      if (prevPage) prevPage.disabled = currentPage <= 1;
      if (nextPage) nextPage.disabled = currentPage >= totalPages;
      if (pageButtons) {
        pageButtons.innerHTML = "";
        const maxBtn = Math.min(totalPages, 10);
        for (let p = 1; p <= maxBtn; p++) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "page-number" + (p === currentPage ? " active" : "");
          button.textContent = String(p);
          button.addEventListener("click", function () {
            currentPage = p;
            doSearch();
          });
          pageButtons.appendChild(button);
        }
      }
    }

    async function doSearch() {
      try {
        const params = collectSearchParams();
        const data = await API.getCourses(params);
        lastSearchTotal = data.total;
        lastSearchItems = data.items;
        currentPage = data.page;
        renderCourses();
      } catch (e) {
        showToast((e && e.message) || "查詢失敗", "error");
      }
    }

    const searchBtn = document.getElementById("searchCourses");
    const clearBtn = document.getElementById("clearSearch");
    if (searchBtn) {
      searchBtn.addEventListener("click", function () {
        currentPage = 1;
        doSearch();
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        ["filterDepartment", "filterGrade", "filterType", "filterProgram", "filterDay"].forEach(function (id) {
          const el = document.getElementById(id);
          if (el) el.value = "";
        });
        const kw = document.getElementById("filterKeyword");
        if (kw) kw.value = "";
        currentPage = 1;
        doSearch();
      });
    }
    const prevPage = document.getElementById("prevPage");
    const nextPage = document.getElementById("nextPage");
    if (prevPage) {
      prevPage.addEventListener("click", function () {
        if (currentPage > 1) {
          currentPage -= 1;
          doSearch();
        }
      });
    }
    if (nextPage) {
      nextPage.addEventListener("click", function () {
        currentPage += 1;
        doSearch();
      });
    }

    // 表格事件委派：詳情 / 預選 / 比較勾選
    courseTableBody.addEventListener("click", async function (e) {
      const nameBtn = e.target.closest(".course-name-btn");
      if (nameBtn) {
        e.preventDefault();
        openCourseDetail(nameBtn.getAttribute("data-course-id"));
        return;
      }
      const addBtn = e.target.closest(".add-course-button");
      if (addBtn) {
        e.preventDefault();
        const id = addBtn.getAttribute("data-course-id");
        try {
          if (wishlistIds.has(id)) {
            await API.removeFromWishlist(id);
            showToast("已從預選清單移除", "success");
          } else {
            await API.addToWishlist(id);
            showToast("已加入預選清單", "success");
          }
          await refreshWishlist();
          renderCourses();
        } catch (err) {
          showToast((err && err.message) || "操作失敗", "error");
        }
        return;
      }
    });
    courseTableBody.addEventListener("change", function (e) {
      if (e.target.classList.contains("compare-checkbox")) {
        const id = e.target.value;
        if (e.target.checked) {
          if (selectedCompareIds.size >= maxCompareCourses) {
            e.target.checked = false;
            showToast("最多比較 " + maxCompareCourses + " 門課", "error");
            return;
          }
          selectedCompareIds.add(id);
        } else {
          selectedCompareIds.delete(id);
        }
        updateCompareBar();
      }
    });

    // ----- 課程詳情 Modal -----
    async function openCourseDetail(courseId) {
      const modal = document.getElementById("courseDetailModal");
      if (!modal) return;
      try {
        const course = await API.getCourse(courseId);
        const setText = function (id, val) {
          const el = document.getElementById(id);
          if (el) el.textContent = val == null || val === "" ? "—" : String(val);
        };
        setText("detailModalTitle", course.name);
        setText("detailModalSerial", "課號：" + (course.code || course.id));
        setText("detailSemester", course.semester);
        setText("detailDeptGrade", course.department + " / " + (course.grade || "—"));
        setText("detailClass", course.className);
        setText("detailTeacher", course.teacher);
        setText("detailTypeCredits", course.type + " / " + course.credits + " 學分");
        setText("detailTimeRoom", (course.timeText || course.day + " " + course.period) + " / " + course.classroom);
        setText("detailStudentsConflict", "修課人數 " + course.students);
        setText("detailRestriction", course.restriction || "無");
        setText("detailSummary", course.summary || "暫無課程摘要");

        const toggleBtn = document.getElementById("detailToggleScheduleBtn");
        if (toggleBtn) {
          toggleBtn.dataset.courseId = course.id;
          toggleBtn.textContent = wishlistIds.has(course.id) ? "移除預選清單" : "加入預選清單";
        }
        modal.classList.add("is-open");
      } catch (e) {
        showToast((e && e.message) || "無法載入課程詳情", "error");
      }
    }

    const detailToggle = document.getElementById("detailToggleScheduleBtn");
    if (detailToggle) {
      detailToggle.addEventListener("click", async function () {
        const id = detailToggle.dataset.courseId;
        if (!id) return;
        try {
          if (wishlistIds.has(id)) {
            await API.removeFromWishlist(id);
            showToast("已移除預選", "success");
          } else {
            await API.addToWishlist(id);
            showToast("已加入預選", "success");
          }
          await refreshWishlist();
          detailToggle.textContent = wishlistIds.has(id) ? "移除預選清單" : "加入預選清單";
          renderCourses();
        } catch (e) {
          showToast((e && e.message) || "操作失敗", "error");
        }
      });
    }

    // ----- 課程比較 -----
    function updateCompareBar() {
      const compareCount = document.getElementById("compareCount");
      const compareBarText = document.getElementById("compareBarText");
      if (compareCount) {
        compareCount.textContent =
          "目前選擇 " + selectedCompareIds.size + " / " + maxCompareCourses + " 門課程";
      }
      if (compareBarText) {
        compareBarText.textContent =
          selectedCompareIds.size > 0
            ? "比較清單 (" + selectedCompareIds.size + "/" + maxCompareCourses + ")"
            : "比較清單 (0/" + maxCompareCourses + ")：尚未勾選課程";
      }
    }

    async function renderCompareCourses() {
      const list = document.getElementById("compareCourseList");
      if (!list) return;
      if (selectedCompareIds.size === 0) {
        list.innerHTML = '<p class="empty-result">請先在課程查詢勾選要比較的課程</p>';
        return;
      }
      try {
        const data = await API.compareCourses(Array.from(selectedCompareIds));
        list.innerHTML = "";
        data.items.forEach(function (c) {
          const card = document.createElement("div");
          card.className = "compare-card";
          card.innerHTML =
            "<h3>" + escapeHtml(c.name) + "</h3>" +
            "<p>教師：" + escapeHtml(c.teacher) + "</p>" +
            "<p>學分／必選修：" + escapeHtml(c.credits) + " / " + escapeHtml(c.type) + "</p>" +
            "<p>時間：" + escapeHtml(c.timeText || (c.day + " " + c.period)) + "</p>" +
            "<p>教室：" + escapeHtml(c.classroom) + "</p>" +
            "<p>系所班級：" + escapeHtml(c.department) + " " + escapeHtml(c.className) + "</p>";
          list.appendChild(card);
        });
        if (data.not_found && data.not_found.length) {
          showToast("有 " + data.not_found.length + " 門課已不存在", "error");
        }
      } catch (e) {
        showToast((e && e.message) || "比較失敗", "error");
      }
    }

    const startCompare = document.getElementById("startCompare");
    if (startCompare) {
      startCompare.addEventListener("click", function () {
        switchPage("course-compare");
        renderCompareCourses();
      });
    }

    // ----- 預選課表 -----
    async function renderSchedule() {
      const grid = document.getElementById("scheduleGrid") || document.getElementById("scheduleTableBody");
      const listBox = document.getElementById("scheduleCourseList");
      try {
        const data = await refreshWishlist();
        if (listBox) {
          listBox.innerHTML = "";
          if (!data.items.length) {
            listBox.innerHTML = '<p class="empty-result">尚未加入任何預選課程</p>';
          } else {
            data.items.forEach(function (c) {
              const row = document.createElement("div");
              row.className = "schedule-item" + (c.has_conflict ? " has-conflict" : "");
              row.innerHTML =
                "<strong>" + escapeHtml(c.name) + "</strong> " +
                escapeHtml(c.timeText || "") + " " + escapeHtml(c.classroom) +
                ' <button type="button" class="small-button" data-remove-id="' + escapeHtml(c.id) + '">移除</button>' +
                (c.has_conflict ? ' <span class="conflict-tag">衝堂</span>' : "");
              listBox.appendChild(row);
            });
            listBox.querySelectorAll("[data-remove-id]").forEach(function (btn) {
              btn.addEventListener("click", async function () {
                try {
                  await API.removeFromWishlist(btn.getAttribute("data-remove-id"));
                  showToast("已移除", "success");
                  renderSchedule();
                  renderCourses();
                } catch (e) {
                  showToast((e && e.message) || "移除失敗", "error");
                }
              });
            });
          }
        }
        // 若有課表格子，依 timeslots 填入
        if (grid) {
          // 簡化：在提示區顯示學分與衝堂數
          const info = document.getElementById("scheduleSummary");
          if (info) {
            info.textContent =
              "共 " + data.items.length + " 門，" +
              data.credits.total + " 學分（必修 " + data.credits.required +
              " / 選修 " + data.credits.elective + "），衝堂 " +
              (data.conflicts ? data.conflicts.length : 0) + " 組";
          }
        }
      } catch (e) {
        showToast((e && e.message) || "載入預選失敗", "error");
      }
    }

    // ----- 變更密碼 -----
    const changePasswordForm = document.getElementById("changePasswordForm");
    if (changePasswordForm) {
      changePasswordForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        const cur = (document.getElementById("currentPassword") || {}).value || "";
        const neu = (document.getElementById("newPassword") || {}).value || "";
        const conf = (document.getElementById("confirmPassword") || {}).value || "";
        if (neu !== conf) {
          showToast("新密碼與確認密碼不一致", "error");
          return;
        }
        try {
          await API.changePassword(cur, neu);
          showToast("密碼已更新", "success");
          changePasswordForm.reset();
        } catch (err) {
          showToast((err && err.message) || "變更失敗", "error");
        }
      });
    }

    // 初始化學生頁
    (async function initStudent() {
      const ok = await ensureLogin();
      if (!ok) return;
      await fillSemesterAndDept();
      await refreshWishlist();
      await doSearch();
      updateCompareBar();
    })();
  }

  // ============================================================
  // 三、管理者端（admin.html）
  // ============================================================
  const adminCourseTableBody = document.getElementById("adminCourseTableBody");
  if (adminCourseTableBody) {
    let currentAdmin = null;
    let adminPage = 1;
    const adminPageSize = 10;
    let adminTotal = 0;
    let adminItems = [];

    async function ensureAdmin() {
      try {
        currentAdmin = await API.me();
        if (currentAdmin.role !== "admin") {
          alert("需要管理者權限");
          window.location.href = "student.html";
          return false;
        }
        const nameEl = document.getElementById("adminDisplayName");
        if (nameEl) nameEl.textContent = currentAdmin.username + "（管理者）";
        return true;
      } catch (e) {
        window.location.href = "index.html";
        return false;
      }
    }

    const adminLogout = document.getElementById("adminLogout");
    if (adminLogout) {
      adminLogout.addEventListener("click", async function (e) {
        e.preventDefault();
        if (!confirm("確定要登出？")) return;
        try { await API.logout(); } catch (err) {}
        window.location.href = "index.html";
      });
    }

    // 側邊選單
    const adminMenus = document.querySelectorAll(".menu-item");
    const adminSections = document.querySelectorAll(".content-section");
    adminMenus.forEach(function (item) {
      item.addEventListener("click", function () {
        const target = item.dataset.target;
        adminMenus.forEach(function (m) { m.classList.remove("active"); });
        adminSections.forEach(function (s) { s.classList.remove("active"); });
        item.classList.add("active");
        const sec = document.getElementById(target);
        if (sec) sec.classList.add("active");
        const pageTitle = document.getElementById("pageTitle");
        const pageBreadcrumb = document.getElementById("pageBreadcrumb");
        const names = {
          "course-manage": "課程管理",
          "course-import": "匯入課程",
          "account-manage": "帳號管理",
          "admin-account": "個人帳號"
        };
        const n = names[target] || "管理者功能";
        if (pageTitle) pageTitle.textContent = n;
        if (pageBreadcrumb) pageBreadcrumb.textContent = "管理者端 / " + n;
        if (target === "account-manage") loadAdminUsers();
      });
    });

    async function fillAdminFilters() {
      const semSel = document.getElementById("adminFilterSemester");
      const deptSel = document.getElementById("adminFilterDepartment");
      try {
        const semesters = await API.getSemesters();
        if (semSel) {
          semSel.innerHTML = "";
          (semesters.length ? semesters : ["115-1"]).forEach(function (s) {
            const o = document.createElement("option");
            o.value = s;
            o.textContent = s;
            semSel.appendChild(o);
          });
        }
        const sem = semSel ? semSel.value : "115-1";
        const depts = await API.getDepartments(sem);
        if (deptSel) {
          deptSel.innerHTML = '<option value="">全部系所</option>';
          depts.forEach(function (d) {
            const o = document.createElement("option");
            o.value = d;
            o.textContent = d;
            deptSel.appendChild(o);
          });
        }
      } catch (e) {
        showToast((e && e.message) || "載入篩選失敗", "error");
      }
    }

    function renderAdminCourses() {
      // 欄位順序必須與 admin.html thead 一致：
      // 系統序號 | 課號 | 課程名稱 | 開課班級 | 授課教師 | 學分 | 必選修 | 星期／節次 | 教室 | 操作
      adminCourseTableBody.innerHTML = "";
      if (!adminItems.length) {
        adminCourseTableBody.innerHTML =
          '<tr><td colspan="10" class="empty-result">查無課程</td></tr>';
      } else {
        adminItems.forEach(function (c) {
          const tr = document.createElement("tr");
          tr.innerHTML =
            "<td>" + escapeHtml(c.id) + "</td>" +
            "<td>" + escapeHtml(c.code || "") + "</td>" +
            "<td>" + escapeHtml(c.name) + "</td>" +
            "<td>" + escapeHtml(c.className) + "</td>" +
            "<td>" + escapeHtml(c.teacher) + "</td>" +
            "<td>" + escapeHtml(c.credits) + "</td>" +
            "<td>" + escapeHtml(c.type) + "</td>" +
            "<td>" + escapeHtml(c.timeText || "") + "</td>" +
            "<td>" + escapeHtml(c.classroom) + "</td>" +
            '<td><button type="button" class="small-button" data-edit="' + escapeHtml(c.id) +
            '">編輯</button> <button type="button" class="small-button" data-del="' +
            escapeHtml(c.id) + '">刪除</button></td>';
          adminCourseTableBody.appendChild(tr);
        });
      }
      const count = document.getElementById("adminCourseCount");
      if (count) count.textContent = "課程列表：共 " + adminTotal + " 筆";
      const info = document.getElementById("adminPaginationInfo");
      const totalPages = Math.max(1, Math.ceil(adminTotal / adminPageSize));
      if (info) info.textContent = "第 " + adminPage + " / " + totalPages + " 頁";
    }

    async function adminSearch() {
      try {
        const semester = (document.getElementById("adminFilterSemester") || {}).value || "115-1";
        const department = (document.getElementById("adminFilterDepartment") || {}).value || "";
        const type = (document.getElementById("adminFilterType") || {}).value || "";
        const keyword = ((document.getElementById("adminFilterKeyword") || {}).value || "").trim();
        const params = {
          semester: semester,
          page: adminPage,
          page_size: adminPageSize
        };
        if (department) params.department = department;
        if (type) params.course_type = type;
        if (keyword) params.keyword = keyword;
        const data = await API.getCourses(params);
        adminTotal = data.total;
        adminItems = data.items;
        adminPage = data.page;
        renderAdminCourses();
      } catch (e) {
        showToast((e && e.message) || "查詢失敗", "error");
      }
    }

    const adminSearchBtn = document.getElementById("adminSearchCourses");
    if (adminSearchBtn) {
      adminSearchBtn.addEventListener("click", function () {
        adminPage = 1;
        adminSearch();
      });
    }
    const adminClear = document.getElementById("adminClearSearch");
    if (adminClear) {
      adminClear.addEventListener("click", function () {
        const dept = document.getElementById("adminFilterDepartment");
        const type = document.getElementById("adminFilterType");
        const kw = document.getElementById("adminFilterKeyword");
        if (dept) dept.value = "";
        if (type) type.value = "";
        if (kw) kw.value = "";
        adminPage = 1;
        adminSearch();
      });
    }
    const adminPrev = document.getElementById("adminPrevPage");
    const adminNext = document.getElementById("adminNextPage");
    if (adminPrev) {
      adminPrev.addEventListener("click", function () {
        if (adminPage > 1) {
          adminPage -= 1;
          adminSearch();
        }
      });
    }
    if (adminNext) {
      adminNext.addEventListener("click", function () {
        adminPage += 1;
        adminSearch();
      });
    }

    adminCourseTableBody.addEventListener("click", async function (e) {
      const del = e.target.closest("[data-del]");
      if (del) {
        const id = del.getAttribute("data-del");
        if (!confirm("確定刪除課程 " + id + "？此操作會一併從學生預選清單移除。")) return;
        try {
          await API.adminDeleteCourse(id);
          showToast("已刪除", "success");
          adminSearch();
        } catch (err) {
          showToast((err && err.message) || "刪除失敗", "error");
        }
        return;
      }
      const edit = e.target.closest("[data-edit]");
      if (edit) {
        const id = edit.getAttribute("data-edit");
        openEditCourseModal(id);
      }
    });

    // 新增 / 編輯課程 Modal（沿用 HTML 既有表單欄位）
    function dayPeriodToTimeText(dayLabel, start, end) {
      const map = {
        "星期一": "一", "星期二": "二", "星期三": "三", "星期四": "四",
        "星期五": "五", "星期六": "六", "星期日": "日"
      };
      const d = map[dayLabel] || String(dayLabel || "").replace("星期", "") || "一";
      if (start === end) return d + " " + start;
      return d + " " + start + "-" + end;
    }

    async function openEditCourseModal(courseId) {
      // HTML 的 Modal id 是 courseModal（不是 courseFormModal / addCourseModal）
      const modal = document.getElementById("courseModal");
      try {
        const c = await API.getCourse(courseId);
        const set = function (id, v) {
          const el = document.getElementById(id);
          if (el) el.value = v == null ? "" : v;
        };
        set("courseCode", c.code);
        set("courseName", c.name);
        set("courseSemester", c.semester || "115-1");
        set("courseDepartment", c.department);
        set("courseClassName", c.className);
        set("courseTeacher", c.teacher);
        set("courseCredits", c.credits);
        set("courseType", c.type || "選修");
        set("courseClassroom", c.classroom);
        set("courseStudents", c.students);
        set("courseSummary", c.summary === "暫無課程摘要" ? "" : c.summary);
        set("courseRestriction", c.restriction === "無" ? "" : c.restriction);

        // 從 timeslots 或 timeText 回填星期與節次
        let dayLabel = c.day || "星期一";
        let start = "1";
        let end = "1";
        if (c.timeslots && c.timeslots.length) {
          const t = c.timeslots[0];
          const map = { 1: "星期一", 2: "星期二", 3: "星期三", 4: "星期四", 5: "星期五", 6: "星期六", 7: "星期日" };
          dayLabel = map[t.weekday] || dayLabel;
          start = String(t.start_period || 1);
          end = String(t.end_period || start);
        } else if (c.period) {
          const parts = String(c.period).split("-");
          start = parts[0] || "1";
          end = parts[1] || start;
        }
        set("courseDay", dayLabel);
        set("coursePeriodStart", start);
        set("coursePeriodEnd", end);

        const title = document.getElementById("courseModalTitle");
        if (title) title.textContent = "編輯課程";
        const hiddenId = document.getElementById("courseEditId");
        if (hiddenId) hiddenId.value = courseId;
        if (modal) {
          modal.dataset.editId = courseId;
          modal.classList.add("is-open");
        }
      } catch (e) {
        showToast((e && e.message) || "載入失敗", "error");
      }
    }

    const openAddCourse = document.getElementById("openAddCourse");
    if (openAddCourse) {
      openAddCourse.addEventListener("click", function () {
        const modal = document.getElementById("courseModal");
        const form = document.getElementById("courseForm");
        if (form) form.reset();
        const title = document.getElementById("courseModalTitle");
        if (title) title.textContent = "新增課程";
        const hiddenId = document.getElementById("courseEditId");
        if (hiddenId) hiddenId.value = "";
        if (modal) {
          delete modal.dataset.editId;
          modal.classList.add("is-open");
        }
      });
    }

    const courseForm = document.getElementById("courseForm");
    if (courseForm) {
      courseForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        const modal = document.getElementById("courseModal");
        const day = (document.getElementById("courseDay") || {}).value || "星期一";
        const ps = (document.getElementById("coursePeriodStart") || {}).value || "1";
        const pe = (document.getElementById("coursePeriodEnd") || {}).value || ps;
        // 欄位名稱必須對應 database/course-utils.js 的 EDITABLE_FIELDS
        const payload = {
          course_no: ((document.getElementById("courseCode") || {}).value || "").trim(),
          name: ((document.getElementById("courseName") || {}).value || "").trim(),
          semester: (document.getElementById("courseSemester") || {}).value || "115-1",
          department: ((document.getElementById("courseDepartment") || {}).value || "").trim(),
          class_name: ((document.getElementById("courseClassName") || {}).value || "").trim(),
          teachers: ((document.getElementById("courseTeacher") || {}).value || "").trim(),
          credits: Number((document.getElementById("courseCredits") || {}).value || 0),
          course_type: (document.getElementById("courseType") || {}).value || "選修",
          time_text: dayPeriodToTimeText(day, ps, pe),
          classroom: ((document.getElementById("courseClassroom") || {}).value || "").trim(),
          enrolled: Number((document.getElementById("courseStudents") || {}).value || 0),
          summary: ((document.getElementById("courseSummary") || {}).value || "").trim() || null,
          restriction: ((document.getElementById("courseRestriction") || {}).value || "").trim() || null
        };
        // 新增時 division / grade 給合理預設，避免必填檢查或空欄
        if (!(modal && modal.dataset.editId)) {
          payload.division = "日間部";
          payload.grade = 1;
        }
        try {
          if (modal && modal.dataset.editId) {
            await API.adminUpdateCourse(modal.dataset.editId, payload);
            showToast("課程已更新", "success");
          } else {
            await API.adminCreateCourse(payload);
            showToast("課程已新增", "success");
          }
          if (modal) modal.classList.remove("is-open");
          adminSearch();
        } catch (err) {
          showToast((err && err.message) || "儲存失敗", "error");
        }
      });
    }

    // ----- 帳號管理 -----
    async function loadAdminUsers() {
      const tbody = document.getElementById("accountTableBody") || document.querySelector("#account-manage tbody");
      if (!tbody) return;
      try {
        const data = await API.adminGetUsers({ page: 1, page_size: 50 });
        const items = data.items || data.users || data || [];
        tbody.innerHTML = "";
        // 後端 users 沒有姓名／系所／email，對齊現有 API 欄位；多餘 thead 欄位以 — 佔位
        (Array.isArray(items) ? items : []).forEach(function (u) {
          const tr = document.createElement("tr");
          const active = u.is_active !== false && u.is_active !== 0;
          const roleLabel = u.role === "admin" ? "管理者" : "學生";
          tr.innerHTML =
            "<td>" + escapeHtml(u.username) + "</td>" +
            "<td>—</td>" +
            "<td>" + escapeHtml(roleLabel) + "</td>" +
            "<td>—</td>" +
            "<td>—</td>" +
            "<td>" + (active ? "啟用" : "停用") + "</td>" +
            "<td>" + escapeHtml(u.created_at || "") + "</td>" +
            '<td><button type="button" class="small-button" data-toggle-user="' +
            escapeHtml(u.id) + '" data-active="' + (active ? "1" : "0") + '">' +
            (active ? "停用" : "啟用") +
            '</button> <button type="button" class="small-button" data-reset-user="' +
            escapeHtml(u.id) + '">重設密碼</button></td>';
          tbody.appendChild(tr);
        });
      } catch (e) {
        showToast((e && e.message) || "載入帳號失敗", "error");
      }
    }

    document.body.addEventListener("click", async function (e) {
      const toggle = e.target.closest("[data-toggle-user]");
      if (toggle) {
        const id = toggle.getAttribute("data-toggle-user");
        const active = toggle.getAttribute("data-active") === "1";
        try {
          await API.adminSetUserActive(id, !active);
          showToast(active ? "已停用" : "已啟用", "success");
          loadAdminUsers();
        } catch (err) {
          showToast((err && err.message) || "操作失敗", "error");
        }
        return;
      }
      const reset = e.target.closest("[data-reset-user]");
      if (reset) {
        const id = reset.getAttribute("data-reset-user");
        const pwd = prompt("請輸入臨時密碼（至少 8 字）");
        if (!pwd) return;
        try {
          await API.adminResetPassword(id, pwd);
          showToast("已重設密碼", "success");
        } catch (err) {
          showToast((err && err.message) || "重設失敗", "error");
        }
      }
    });

    const addUserForm = document.getElementById("addUserForm");
    if (addUserForm) {
      addUserForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        const username = (document.getElementById("newUsername") || document.getElementById("userAccount") || {}).value;
        const password = (document.getElementById("newUserPassword") || document.getElementById("userPassword") || {}).value;
        const role = (document.getElementById("newUserRole") || document.getElementById("userRole") || {}).value || "student";
        try {
          await API.adminCreateUser(username, password, role);
          showToast("帳號已建立", "success");
          addUserForm.reset();
          loadAdminUsers();
        } catch (err) {
          showToast((err && err.message) || "建立失敗", "error");
        }
      });
    }

    // 管理者改自己密碼
    const adminPwdForm = document.getElementById("adminChangePasswordForm") || document.getElementById("changePasswordForm");
    if (adminPwdForm && document.body.classList.contains("admin-page")) {
      adminPwdForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        const cur = (document.getElementById("currentPassword") || {}).value || "";
        const neu = (document.getElementById("newPassword") || {}).value || "";
        const conf = (document.getElementById("confirmPassword") || {}).value || "";
        if (neu && conf && neu !== conf) {
          showToast("新密碼與確認不一致", "error");
          return;
        }
        try {
          await API.changePassword(cur, neu);
          showToast("密碼已更新", "success");
          adminPwdForm.reset();
        } catch (err) {
          showToast((err && err.message) || "變更失敗", "error");
        }
      });
    }

    (async function initAdmin() {
      const ok = await ensureAdmin();
      if (!ok) return;
      await fillAdminFilters();
      await adminSearch();
    })();
  }
});
