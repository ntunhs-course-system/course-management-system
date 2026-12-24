/**
 * 管理者頁（admin.html）
 *   1. 課程管理：查詢、新增、編輯、刪除
 *   2. 匯入課程：讀取 CSV → 後端檢查（預覽）→ 確認匯入
 *   3. 帳號管理：查詢、新增、編輯、停用 / 啟用、重設密碼
 * 「個人帳號」由 common.js 處理。
 */
document.addEventListener("DOMContentLoaded", async function () {
  "use strict";

  var API = window.CourseAPI;
  var App = window.App;
  var $ = App.$;
  var esc = App.escapeHtml;
  var PAGE_SIZE = 20;

  var state = {
    coursePage: 1,
    userPage: 1,
    editingCourse: null, // 編輯中的課程（新增時為 null）
    editingUser: null,   // 編輯中的帳號（新增時為 null）
    resetUser: null,     // 要重設密碼的帳號
    importRows: null,    // 已解析、等待確認匯入的 CSV 資料
    users: []            // 目前帳號列表這一頁的資料
  };

  var shell = await App.initShell({
    role: "admin",
    onSwitch: function (target) { if (target === "user-manage") loadUsers(); }
  });
  if (!shell) return;
  var me = shell.user;

  // ======================================================================
  // 1. 課程管理
  // ======================================================================

  // 可多選的查詢條件
  var multi = {
    department: App.multiSelect($("#cDepartment"), { labelledBy: "cDepartmentLabel" }),
    category: App.multiSelect($("#cCategory"), { labelledBy: "cCategoryLabel" })
  };

  /** 載入學期、系所、課別選項（課程表單與帳號表單的系所也用這份清單提示） */
  async function loadFilters(semester) {
    var f = await API.getFilters(semester);
    App.fillSelect($("#cSemester"), f.semesters);
    $("#cSemester").value = f.semester;
    multi.department.setOptions(f.departments);
    multi.category.setOptions(f.categories);
    $("#departmentList").innerHTML = f.departments.map(function (d) { return '<option value="' + esc(d) + '">'; }).join("");
    $("#importSemester").value = f.semester;
  }

  async function loadCourses() {
    try {
      var data = await API.searchCourses({
        semester: $("#cSemester").value,
        department: multi.department.values().join(","),
        category: multi.category.values().join(","),
        keyword: $("#cKeyword").value.trim(),
        page: state.coursePage,
        page_size: PAGE_SIZE
      });
      $("#adminCourseCount").textContent = "課程列表：共 " + data.total + " 筆";
      $("#adminCourseBody").innerHTML = data.items.length ? data.items.map(function (c) {
        return "<tr>" +
          '<td class="nowrap muted">' + esc(c.id) + "</td>" +
          '<td class="nowrap muted">' + esc(App.orDash(c.course_no)) + "</td>" +
          "<td>" + esc(c.name) + (c.cancelled ? '<span class="tag tag-danger">停開</span>' : "") + "</td>" +
          '<td class="nowrap">' + esc(App.orDash(c.class_name)) + "</td>" +
          "<td>" + esc(App.orDash(c.teachers)) + "</td>" +
          '<td class="num">' + esc(c.credits) + "</td>" +
          '<td class="nowrap">' + esc(App.shortCategory(c.category)) + "</td>" +
          '<td class="nowrap">' + esc(App.formatTime(c.time_text)) + "</td>" +
          "<td>" + esc(App.orDash(c.classroom)) + "</td>" +
          '<td class="num nowrap">' +
            '<button type="button" class="btn btn-outline btn-sm" data-edit-course="' + esc(c.id) + '">編輯</button> ' +
            '<button type="button" class="btn btn-danger btn-sm" data-delete-course="' + esc(c.id) + '" data-name="' + esc(c.name) + '">刪除</button>' +
          "</td></tr>";
      }).join("") : '<tr><td colspan="10" class="empty">查無課程</td></tr>';
      App.renderPagination($("#adminCoursePagination"), data.total, data.page, PAGE_SIZE, function (page) {
        state.coursePage = page;
        loadCourses();
        $("#adminCourseWrap").scrollTop = 0;
      });
    } catch (err) {
      App.toastError(err, "查詢失敗");
    }
  }

  $("#courseSearchForm").addEventListener("submit", function (event) {
    event.preventDefault();
    state.coursePage = 1;
    loadCourses();
  });
  $("#courseSearchForm").addEventListener("reset", function () {
    multi.department.clear();
    multi.category.clear();
    setTimeout(function () { state.coursePage = 1; loadCourses(); }, 0);
  });
  $("#cSemester").addEventListener("change", async function () {
    await loadFilters(this.value);
    state.coursePage = 1;
    loadCourses();
  });

  $("#adminCourseBody").addEventListener("click", async function (event) {
    var edit = event.target.closest("[data-edit-course]");
    if (edit) return openCourseForm(edit.getAttribute("data-edit-course"));
    var del = event.target.closest("[data-delete-course]");
    if (!del) return;
    var id = del.getAttribute("data-delete-course");
    var ok = await App.confirmDialog(
      "確定要刪除「" + del.getAttribute("data-name") + "」（" + id + "）嗎？學生預選清單中的這門課也會一併移除。",
      { title: "刪除課程", danger: true, okText: "刪除" });
    if (!ok) return;
    try {
      var res = await API.adminDeleteCourse(id);
      App.toast("已刪除，並從 " + res.removed_from_wishlists + " 份預選清單移除", "success");
      loadCourses();
    } catch (err) {
      App.toastError(err, "刪除失敗");
    }
  });

  // ---------- 新增 / 編輯課程 ----------
  var courseForm = $("#courseForm");
  var NUMBER_FIELDS = ["grade", "credits", "enrolled"];

  /** 表單內容轉成 API 欄位（空白欄位為 null，數字欄位轉成數字） */
  function readCourseForm() {
    var data = {};
    Array.prototype.forEach.call(courseForm.elements, function (el) {
      if (!el.name) return;
      var value = el.value.trim();
      data[el.name] = value === "" ? null : NUMBER_FIELDS.indexOf(el.name) >= 0 ? Number(value) : value;
    });
    return data;
  }

  async function openCourseForm(id) {
    courseForm.reset();
    $("#courseFormMessage").textContent = "";
    state.editingCourse = null;
    try {
      if (id) {
        var c = await API.getCourse(id);
        state.editingCourse = c;
        Array.prototype.forEach.call(courseForm.elements, function (el) {
          if (el.name) el.value = c[el.name] == null ? "" : c[el.name];
        });
      } else {
        $("#ceSemester").value = $("#cSemester").value;
        $("#ceCategory").value = "專業選修(系所)";
      }
      $("#courseModalTitle").textContent = id ? "編輯課程" : "新增課程";
      $("#courseModalSub").textContent = id ? "系統序號：" + id : "新課程的系統序號會自動產生（A00001 格式）";
      App.openModal("courseModal");
    } catch (err) {
      App.toastError(err, "無法載入課程");
    }
  }

  $("#openAddCourse").addEventListener("click", function () { openCourseForm(null); });

  courseForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    var data = readCourseForm();
    var original = state.editingCourse;
    try {
      if (original) {
        // 編輯時只送出有改動的欄位，後端只記錄真正被修改的部分
        var changes = {};
        Object.keys(data).forEach(function (field) {
          var before = original[field] == null ? null : original[field];
          if (String(before) !== String(data[field])) changes[field] = data[field];
        });
        if (!Object.keys(changes).length) { App.closeModal("courseModal"); return App.toast("沒有任何變更"); }
        await API.adminUpdateCourse(original.id, changes);
        App.toast("課程已更新", "success");
      } else {
        // 新增時不送空白欄位，交給後端套用預設值
        Object.keys(data).forEach(function (field) { if (data[field] === null) delete data[field]; });
        var created = await API.adminCreateCourse(data);
        App.toast("已新增課程 " + created.id, "success");
      }
      App.closeModal("courseModal");
      loadCourses();
    } catch (err) {
      $("#courseFormMessage").textContent = err.message;
    }
  });

  // ======================================================================
  // 2. 匯入課程（CSV）
  // ======================================================================

  // CSV 欄位名稱 → API 欄位
  var CSV_COLUMNS = {
    課號: "course_no", 課程名稱: "name", 英文名稱: "name_en", 開課系所: "department", 部別: "division",
    年級: "grade", 開課班級: "class_name", 授課教師: "teachers", 學分: "credits",
    課別: "category", 上課週次: "weeks", 上課時間: "time_text", 教室: "classroom", 修課人數: "enrolled",
    課程摘要: "summary", 修課限制: "restriction"
  };

  /** 解析 CSV 文字（支援雙引號包住的欄位、欄位內換行與 "" 跳脫） */
  function parseCsv(text) {
    var rows = [];
    var row = [];
    var field = "";
    var quoted = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (ch === '"') quoted = false;
        else field += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += ch;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (v) { return v.trim() !== ""; }); });
  }

  /** 讀檔：先用 UTF-8 解碼，出現亂碼就改用 Big5（Excel 另存的 CSV 常是 Big5） */
  async function readCsvFile(file) {
    var buffer = await file.arrayBuffer();
    var text = new TextDecoder("utf-8").decode(buffer);
    if (text.indexOf("\uFFFD") >= 0) text = new TextDecoder("big5").decode(buffer);
    return text.replace(/^\uFEFF/, "");
  }

  /** CSV 轉成 API 用的課程物件陣列 */
  function csvToCourses(rows, semester) {
    var header = rows[0].map(function (h) { return h.trim(); });
    var unknown = header.filter(function (h) { return h && !CSV_COLUMNS[h]; });
    if (unknown.length) throw new Error("看不懂的欄位：" + unknown.join("、") + "（請參考範本檔）");
    if (header.indexOf("課程名稱") < 0) throw new Error("第一列必須是欄位名稱，且包含「課程名稱」");
    return rows.slice(1).map(function (cells) {
      var course = { semester: semester };
      header.forEach(function (h, i) {
        var value = (cells[i] || "").trim();
        if (!h || value === "") return;
        var field = CSV_COLUMNS[h];
        course[field] = ["grade", "credits", "enrolled"].indexOf(field) >= 0 && /^\d+$/.test(value) ? Number(value) : value;
      });
      return course;
    });
  }

  $("#previewImport").addEventListener("click", async function () {
    var file = $("#importFile").files[0];
    if (!file) return App.toast("請先選擇 CSV 檔案", "error");
    if (file.size > 2 * 1024 * 1024) return App.toast("檔案太大（上限 2 MB）", "error");
    try {
      var rows = parseCsv(await readCsvFile(file));
      if (rows.length < 2) return App.toast("檔案裡沒有資料列", "error");
      var courses = csvToCourses(rows, $("#importSemester").value.trim());
      var result = await API.adminImportCourses(courses, true); // dry_run：只檢查
      state.importRows = courses;
      renderImportPreview(courses, result);
    } catch (err) {
      App.toastError(err, "無法讀取檔案");
    }
  });

  function renderImportPreview(courses, result) {
    var errors = {};
    result.errors.forEach(function (e) { errors[e.row] = e.message; });
    $("#importSummary").textContent = "匯入預覽：共 " + result.total + " 筆，可匯入 " + result.valid + " 筆，錯誤 " + result.errors.length + " 筆";
    $("#importPreviewBody").innerHTML = courses.map(function (c, i) {
      var err = errors[i + 1];
      return "<tr>" +
        '<td class="num">' + (i + 2) + "</td>" + // CSV 的第幾列（第 1 列是標題）
        '<td class="nowrap muted">' + esc(App.orDash(c.course_no)) + "</td>" +
        "<td>" + esc(App.orDash(c.name)) + "</td>" +
        "<td>" + esc(App.orDash(c.department)) + "</td>" +
        "<td>" + esc(App.orDash(c.class_name)) + "</td>" +
        "<td>" + esc(App.orDash(c.teachers)) + "</td>" +
        '<td class="num">' + esc(App.orDash(c.credits)) + "</td>" +
        '<td class="nowrap">' + esc(App.orDash(c.category)) + "</td>" +
        '<td class="nowrap">' + esc(App.formatTime(c.time_text)) + "</td>" +
        "<td>" + esc(App.orDash(c.classroom)) + "</td>" +
        "<td>" + (err ? '<span class="tag tag-danger">錯誤</span> ' + esc(err) : '<span class="tag tag-success">可匯入</span>') + "</td></tr>";
    }).join("");
    $("#confirmImport").disabled = result.valid === 0;
    $("#importPreview").hidden = false;
  }

  $("#cancelImport").addEventListener("click", function () {
    state.importRows = null;
    $("#importPreview").hidden = true;
    $("#importFile").value = "";
  });

  $("#confirmImport").addEventListener("click", async function () {
    if (!state.importRows) return;
    try {
      var result = await API.adminImportCourses(state.importRows, false);
      App.toast("已匯入 " + result.imported + " 筆課程" + (result.errors.length ? "，略過 " + result.errors.length + " 筆錯誤" : ""), "success");
      $("#cancelImport").click();
      loadCourses();
    } catch (err) {
      App.toastError(err, "匯入失敗");
    }
  });

  // 範本檔：加上 BOM，Excel 打開才不會亂碼
  $("#downloadTemplate").addEventListener("click", function () {
    var header = Object.keys(CSV_COLUMNS);
    var example = ["9999", "資料庫系統", "Database Systems", "資訊管理系", "日間部", "2", "資日四20", "王小明", "3",
      "專業選修(系所)", "全18週", "二 3-4、四 1", "F601", "50", "介紹關聯式資料庫設計與 SQL", "本系四技一般生"];
    var csv = "\uFEFF" + [header, example].map(function (r) {
      return r.map(function (v) { return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(",");
    }).join("\r\n");
    var link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = "課程匯入範本.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  });

  // ======================================================================
  // 3. 帳號管理
  // ======================================================================
  async function loadUsers() {
    try {
      var data = await API.adminListUsers({
        role: $("#uRole").value,
        is_active: $("#uActive").value,
        keyword: $("#uKeyword").value.trim(),
        page: state.userPage,
        page_size: PAGE_SIZE
      });
      $("#userCount").textContent = "帳號列表：共 " + data.total + " 筆";
      $("#userBody").innerHTML = data.items.length ? data.items.map(function (u) {
        var self = u.id === me.id;
        return "<tr>" +
          "<td>" + esc(u.username) + (self ? '<span class="tag tag-muted">目前登入</span>' : "") +
            (u.must_change_password ? '<span class="tag tag-muted">待改密碼</span>' : "") + "</td>" +
          "<td>" + esc(App.orDash(u.display_name)) + "</td>" +
          "<td>" + (u.role === "admin" ? "管理者" : "學生") + "</td>" +
          "<td>" + esc(App.orDash(u.department)) + "</td>" +
          "<td>" + esc(App.orDash(u.email)) + "</td>" +
          "<td>" + (u.is_active ? '<span class="tag tag-success">啟用</span>' : '<span class="tag tag-danger">停用</span>') + "</td>" +
          '<td class="nowrap">' + esc(App.orDash(u.last_login_at)) + "</td>" +
          '<td class="num nowrap">' +
            '<button type="button" class="btn btn-outline btn-sm" data-edit-user="' + u.id + '">編輯</button> ' +
            (self ? "" :
              '<button type="button" class="btn btn-outline btn-sm" data-toggle-user="' + u.id + '">' + (u.is_active ? "停用" : "啟用") + "</button> " +
              '<button type="button" class="btn btn-outline btn-sm" data-reset-user="' + u.id + '">重設密碼</button>') +
          "</td></tr>";
      }).join("") : '<tr><td colspan="8" class="empty">查無帳號</td></tr>';
      state.users = data.items;
      App.renderPagination($("#userPagination"), data.total, data.page, PAGE_SIZE, function (page) {
        state.userPage = page;
        loadUsers();
      });
    } catch (err) {
      App.toastError(err, "載入帳號失敗");
    }
  }

  function findUser(id) {
    return state.users.find(function (u) { return u.id === Number(id); });
  }

  $("#userSearchForm").addEventListener("submit", function (event) {
    event.preventDefault();
    state.userPage = 1;
    loadUsers();
  });
  $("#userSearchForm").addEventListener("reset", function () {
    setTimeout(function () { state.userPage = 1; loadUsers(); }, 0);
  });

  $("#userBody").addEventListener("click", async function (event) {
    var edit = event.target.closest("[data-edit-user]");
    if (edit) return openUserForm(findUser(edit.getAttribute("data-edit-user")));

    var reset = event.target.closest("[data-reset-user]");
    if (reset) {
      state.resetUser = findUser(reset.getAttribute("data-reset-user"));
      $("#resetForm").reset();
      $("#resetMessage").textContent = "";
      $("#resetTarget").textContent = "帳號：" + state.resetUser.username + "（" + (state.resetUser.display_name || "未填姓名") + "）";
      return App.openModal("resetModal");
    }

    var toggle = event.target.closest("[data-toggle-user]");
    if (!toggle) return;
    var user = findUser(toggle.getAttribute("data-toggle-user"));
    var turnOff = user.is_active;
    if (turnOff && !(await App.confirmDialog("確定要停用「" + user.username + "」嗎？對方會立刻被登出。", { danger: true, okText: "停用" }))) return;
    try {
      await API.adminUpdateUser(user.id, { is_active: !turnOff });
      App.toast(turnOff ? "已停用" : "已啟用", "success");
      loadUsers();
    } catch (err) {
      App.toastError(err);
    }
  });

  // ---------- 新增 / 編輯帳號 ----------
  function openUserForm(user) {
    state.editingUser = user || null;
    $("#userForm").reset();
    $("#userFormMessage").textContent = "";
    $("#userModalTitle").textContent = user ? "編輯帳號" : "新增帳號";
    $("#ufUsername").value = user ? user.username : "";
    $("#ufUsername").disabled = Boolean(user); // 帳號建立後不能改
    $("#ufRole").value = user ? user.role : "student";
    $("#ufRole").disabled = Boolean(user && user.id === me.id); // 不能改自己的身分
    $("#ufName").value = user ? user.display_name || "" : "";
    $("#ufDepartment").value = user ? user.department || "" : "";
    $("#ufEmail").value = user ? user.email || "" : "";
    $("#ufPasswordField").hidden = Boolean(user); // 編輯時用「重設密碼」改密碼
    App.openModal("userModal");
  }

  $("#openAddUser").addEventListener("click", function () { openUserForm(null); });

  $("#userForm").addEventListener("submit", async function (event) {
    event.preventDefault();
    var data = {
      role: $("#ufRole").value,
      display_name: $("#ufName").value.trim(),
      department: $("#ufDepartment").value.trim(),
      email: $("#ufEmail").value.trim()
    };
    try {
      if (state.editingUser) {
        if (state.editingUser.id === me.id) delete data.role;
        await API.adminUpdateUser(state.editingUser.id, data);
        App.toast("帳號已更新", "success");
      } else {
        data.username = $("#ufUsername").value.trim();
        data.password = $("#ufPassword").value;
        await API.adminCreateUser(data);
        App.toast("已建立帳號 " + data.username + "，對方第一次登入需修改密碼", "success");
      }
      App.closeModal("userModal");
      loadUsers();
    } catch (err) {
      $("#userFormMessage").textContent = err.message;
    }
  });

  $("#resetForm").addEventListener("submit", async function (event) {
    event.preventDefault();
    try {
      await API.adminResetPassword(state.resetUser.id, $("#resetPassword").value);
      App.closeModal("resetModal");
      App.toast("已重設「" + state.resetUser.username + "」的密碼", "success");
      loadUsers();
    } catch (err) {
      $("#resetMessage").textContent = err.message;
    }
  });

  // ======================================================================
  // 初始化
  // ======================================================================
  try {
    await loadFilters();
    await loadCourses();
  } catch (err) {
    App.toastError(err, "載入失敗");
  }
});
