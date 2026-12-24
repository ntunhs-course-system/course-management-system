/**
 * 學生頁（student.html）
 *   1. 課程查詢：條件查詢、分頁、勾選比較、加入 / 移除預選
 *   2. 預選課模擬：學分統計、衝堂明細、週課表、預選清單
 *   3. 課程比較：最多 3 門並排比較
 *   4. 課程詳情與教室位置（校本部示意圖）
 * 「個人帳號」由 common.js 處理。
 */
document.addEventListener("DOMContentLoaded", async function () {
  "use strict";

  var API = window.CourseAPI;
  var App = window.App;
  var $ = App.$;
  var esc = App.escapeHtml;

  var PAGE_SIZE = 20;
  var MAX_COMPARE = 3;
  var COMPARE_KEY = "compareCourses"; // sessionStorage：比較清單 [{ id, name }]

  var state = {
    page: 1,
    wishlist: { items: [], conflicts: [], credits: { required: 0, elective: 0, total: 0, min: 9, max: 25 } },
    compare: loadCompare(),
    detail: null,       // 目前詳情視窗裡的課程
    buildings: null     // 大樓清單（第一次開地圖時才載入）
  };

  var shell = await App.initShell({ role: "student", onSwitch: onSwitch });
  if (!shell) return;

  /** 側欄切換頁面時，載入該頁需要的資料 */
  function onSwitch(target) {
    if (target === "course-compare") renderCompare();
    if (target === "course-schedule") refreshWishlist();
  }

  // ======================================================================
  // 共用：顯示用的小函式
  // ======================================================================

  /** 課程名稱後面的狀態標籤 */
  function statusTags(c) {
    var tags = "";
    if (c.cancelled) tags += '<span class="tag tag-danger">停開</span>';
    else if (c.conflict) tags += '<span class="tag tag-danger">衝堂</span>';
    if (c.in_wishlist) tags += '<span class="tag tag-success">已預選</span>';
    return tags;
  }

  /** 教室文字：有教室就做成可以點開地圖的連結 */
  function roomLink(c) {
    if (!c.classroom) return '<span class="muted">未排定</span>';
    return '<button type="button" class="link-like" data-action="map" data-id="' + esc(c.id) + '">' + esc(c.classroom) + "</button>";
  }

  /** 預選按鈕：停開的課不能加入 */
  function wishlistButton(c) {
    if (c.in_wishlist) {
      return '<button type="button" class="btn btn-danger btn-sm" data-action="wishlist" data-id="' + esc(c.id) + '">移除預選</button>';
    }
    return '<button type="button" class="btn btn-outline btn-sm" data-action="wishlist" data-id="' + esc(c.id) + '"' +
      (c.cancelled ? ' disabled title="本課程已停開"' : "") + ">加入預選</button>";
  }

  // ======================================================================
  // 1. 課程查詢
  // ======================================================================
  var form = $("#searchForm");

  // 可以多選的查詢條件（學期只能選一個）
  var multi = {
    department: App.multiSelect($("#fDepartment"), { labelledBy: "fDepartmentLabel" }),
    grade: App.multiSelect($("#fGrade"), { labelledBy: "fGradeLabel" }),
    category: App.multiSelect($("#fCategory"), { labelledBy: "fCategoryLabel" }),
    division: App.multiSelect($("#fDivision"), { labelledBy: "fDivisionLabel" }),
    weekday: App.multiSelect($("#fWeekday"), { labelledBy: "fWeekdayLabel" }),
    period: App.multiSelect($("#fPeriod"), { labelledBy: "fPeriodLabel" })
  };

  /** 載入查詢條件的選項（換學期時重新載入系所等選項） */
  async function loadFilters(semester) {
    var f = await API.getFilters(semester);
    App.fillSelect($("#fSemester"), f.semesters);
    $("#fSemester").value = f.semester;
    $("#topbarSemester").textContent = f.semester + " 學期";
    multi.department.setOptions(f.departments);
    multi.grade.setOptions(f.grades.map(function (g) { return { value: g, label: g + " 年級" }; }));
    multi.category.setOptions(f.categories);
    multi.division.setOptions(f.divisions);
    multi.weekday.setOptions([1, 2, 3, 4, 5, 6, 7].map(function (d) { return { value: d, label: "星期" + App.DAY_NAMES[d] }; }));
    var periods = [];
    for (var p = 1; p <= f.max_period; p++) periods.push({ value: p, label: "第 " + p + " 節（" + App.PERIOD_TIMES[p] + "）" });
    multi.period.setOptions(periods);
  }

  /** 表單的值整理成查詢參數；多選的條件用逗號串起來 */
  function searchParams() {
    var params = {
      semester: $("#fSemester").value,
      keyword: $("#fKeyword").value.trim(),
      page: state.page,
      page_size: PAGE_SIZE
    };
    Object.keys(multi).forEach(function (key) { params[key] = multi[key].values().join(","); });
    return params;
  }

  async function search() {
    try {
      var data = await API.searchCourses(searchParams());
      renderCourses(data);
    } catch (err) {
      App.toastError(err, "查詢失敗");
    }
  }

  function renderCourses(data) {
    $("#resultCount").textContent = "查詢結果：共 " + data.total + " 筆";
    var body = $("#courseTableBody");
    if (!data.items.length) {
      body.innerHTML = '<tr><td colspan="11" class="empty">查無符合條件的課程</td></tr>';
    } else {
      body.innerHTML = data.items.map(function (c) {
        var checked = state.compare.some(function (x) { return x.id === c.id; });
        return '<tr class="' + (c.cancelled ? "is-cancelled" : "") + '">' +
          '<td class="num"><input type="checkbox" data-action="compare" data-id="' + esc(c.id) + '" data-name="' + esc(c.name) + '"' +
            (checked ? " checked" : "") + ' aria-label="比較 ' + esc(c.name) + '"></td>' +
          '<td class="nowrap muted">' + esc(App.orDash(c.course_no)) + "</td>" +
          '<td><button type="button" class="link-like" data-action="detail" data-id="' + esc(c.id) + '">' + esc(c.name) + "</button>" +
            statusTags(c) + "</td>" +
          "<td>" + esc(App.orDash(c.teachers)) + "</td>" +
          '<td class="nowrap">' + esc(App.orDash(c.class_name)) + "</td>" +
          '<td class="num">' + esc(c.credits) + "</td>" +
          '<td class="nowrap">' + esc(App.shortCategory(c.category)) + "</td>" +
          '<td class="nowrap">' + esc(App.formatTime(c.time_text)) +
            (c.weeks !== "全18週" ? '<div class="muted">' + esc(c.weeks) + "</div>" : "") + "</td>" +
          "<td>" + roomLink(c) + "</td>" +
          '<td class="num">' + esc(App.orDash(c.enrolled)) + "</td>" +
          '<td class="num">' + wishlistButton(c) + "</td></tr>";
      }).join("");
    }
    App.renderPagination($("#coursePagination"), data.total, data.page, PAGE_SIZE, function (page) {
      state.page = page;
      search();
      $("#courseTableWrap").scrollTop = 0;
    });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    state.page = 1;
    search();
  });
  // 「清除」：表單回到預設值後重新查詢（reset 事件發生時欄位還沒清，所以延後一下）
  form.addEventListener("reset", function () {
    Object.keys(multi).forEach(function (key) { multi[key].clear(); });
    setTimeout(function () { state.page = 1; search(); }, 0);
  });
  $("#fSemester").addEventListener("change", async function () {
    await loadFilters(this.value);
    state.page = 1;
    search();
  });

  // 表格裡的按鈕（課程名稱、教室、預選、比較勾選）用事件委派處理
  document.addEventListener("click", function (event) {
    var btn = event.target.closest("[data-action]");
    if (!btn || btn.disabled) return;
    var id = btn.getAttribute("data-id");
    var action = btn.getAttribute("data-action");
    if (action === "detail") openDetail(id);
    else if (action === "map") openMapById(id);
    else if (action === "wishlist") toggleWishlist(id);
    else if (action === "uncompare") { removeCompare(id); renderCompare(); }
  });
  $("#courseTableBody").addEventListener("change", function (event) {
    var box = event.target;
    if (box.getAttribute("data-action") !== "compare") return;
    if (box.checked && !addCompare(box.getAttribute("data-id"), box.getAttribute("data-name"))) box.checked = false;
    if (!box.checked) removeCompare(box.getAttribute("data-id"));
  });

  // ======================================================================
  // 2. 預選清單與課表
  // ======================================================================

  /** 加入或移除預選，成功後更新所有相關畫面 */
  async function toggleWishlist(id) {
    var inList = state.wishlist.items.some(function (c) { return c.id === id; });
    try {
      var summary = inList ? await API.removeFromWishlist(id) : await API.addToWishlist(id);
      applyWishlist(summary);
      App.toast(inList ? "已從預選清單移除" : "已加入預選清單", "success");
      var added = summary.items.find(function (c) { return c.id === id; });
      if (added && added.has_conflict) App.toast("注意：這門課與預選清單中的其他課衝堂", "error");
      // 查詢結果的「衝堂 / 已預選」標記、比較表、詳情視窗都要跟著更新
      search();
      if ($("#course-compare").classList.contains("active")) renderCompare();
      if (state.detail && state.detail.id === id) openDetail(id);
    } catch (err) {
      App.toastError(err);
    }
  }

  async function refreshWishlist() {
    try {
      applyWishlist(await API.getWishlist());
    } catch (err) {
      App.toastError(err, "無法載入預選清單");
    }
  }

  /** 用後端回傳的預選摘要重畫：側欄學分、統計、提醒、課表、清單 */
  function applyWishlist(summary) {
    state.wishlist = summary;
    var cr = summary.credits;
    var count = summary.items.length;

    // 側欄學分小卡
    $("#wishlistBadge").textContent = count;
    $("#sideCredits").textContent = cr.total + " / " + cr.max;
    var bar = $("#sideCreditBar");
    bar.style.width = Math.min(100, (cr.total / cr.max) * 100) + "%";
    bar.className = "credit-bar" + (cr.total > cr.max ? " is-over" : cr.total < cr.min ? " is-low" : "");
    $("#sideCreditHint").textContent = count === 0 ? "尚未加入課程"
      : cr.total < cr.min ? "還差 " + (cr.min - cr.total) + " 學分達最低門檻"
      : cr.total > cr.max ? "已超過 " + cr.max + " 學分上限" : "學分在規定範圍內";

    // 統計與提醒
    $("#kpiCount").textContent = count + " 門";
    $("#kpiRequired").textContent = cr.required;
    $("#kpiElective").textContent = cr.elective;
    $("#kpiTotal").textContent = cr.total + " / " + cr.max;
    var notice = $("#creditNotice");
    notice.className = "notice" + (cr.in_range ? " is-ok" : "");
    notice.textContent = cr.in_range
      ? "學分正常：目前 " + cr.total + " 學分，在四技每學期 " + cr.min + "～" + cr.max + " 學分的規定範圍內。"
      : cr.total < cr.min
        ? "學分提醒：目前 " + cr.total + " 學分，低於四技每學期最低應修 " + cr.min + " 學分。"
        : "學分提醒：目前 " + cr.total + " 學分，超過每學期上限 " + cr.max + " 學分。";

    renderConflicts(summary);
    renderTimetable(summary.items);
    renderWishlistTable(summary.items);
  }

  function renderConflicts(summary) {
    var box = $("#conflictNotice");
    if (!summary.conflicts.length) { box.hidden = true; return; }
    var names = {};
    summary.items.forEach(function (c) { names[c.id] = c.name; });
    box.hidden = false;
    box.innerHTML = "<strong>衝堂提醒：共 " + summary.conflicts.length + " 組</strong><ul>" +
      summary.conflicts.map(function (x) {
        var periods = x.from_period === x.to_period ? x.from_period : x.from_period + "-" + x.to_period;
        return "<li>星期" + App.DAY_NAMES[x.weekday] + " 第 " + periods + " 節：" +
          esc(names[x.course_a]) + " ↔ " + esc(names[x.course_b]) + "</li>";
      }).join("") + "</ul>";
  }

  /**
   * 週課表（CSS Grid，見 style.css 的 .timetable）：
   *   一欄一天（六、日有課才顯示）、一列一節（至少顯示到第 9 節）。
   *   每個上課時段畫成一個方塊，用 grid-row 跨越它的節次，例如 2-4 節就是一個佔 3 列的方塊，
   *   裡面寫課名與教室。同一天時間重疊的課（衝堂）會並排，並標成紅色。
   */
  function renderTimetable(items) {
    var days = [1, 2, 3, 4, 5];
    var maxPeriod = 9;
    var blocks = [];
    items.forEach(function (c) {
      c.timeslots.forEach(function (t) {
        if (days.indexOf(t.weekday) < 0) days.push(t.weekday);
        maxPeriod = Math.max(maxPeriod, t.end_period);
        blocks.push({ course: c, day: t.weekday, start: t.start_period, end: t.end_period });
      });
    });
    days.sort();

    // 同一天裡，時間重疊的方塊分到不同「欄位」（lane）並排；lanes 記錄這一群重疊的方塊要分幾欄
    days.forEach(function (day) {
      var list = blocks.filter(function (b) { return b.day === day; })
        .sort(function (x, y) { return x.start - y.start || y.end - x.end; });
      var group = [];
      var groupEnd = 0;
      function closeGroup() {
        var lanes = group.reduce(function (n, b) { return Math.max(n, b.lane + 1); }, 1);
        group.forEach(function (b) { b.lanes = lanes; });
        group = [];
      }
      list.forEach(function (b) {
        if (group.length && b.start > groupEnd) closeGroup();
        var used = group.filter(function (g) { return g.end >= b.start; }).map(function (g) { return g.lane; });
        b.lane = 0;
        while (used.indexOf(b.lane) >= 0) b.lane++;
        group.push(b);
        groupEnd = Math.max(groupEnd, b.end);
      });
      if (group.length) closeGroup();
    });

    var tt = $("#timetable");
    tt.style.setProperty("--days", days.length);
    tt.style.setProperty("--periods", maxPeriod);

    var html = '<div class="tt-head" style="grid-area:1/1">節次</div>';
    days.forEach(function (d, i) {
      html += '<div class="tt-head" style="grid-area:1/' + (i + 2) + '">星期' + App.DAY_NAMES[d] + "</div>";
    });
    // 底下的格線：節次欄 + 每天每節一個空格
    for (var p = 1; p <= maxPeriod; p++) {
      html += '<div class="tt-period" style="grid-area:' + (p + 1) + '/1">第 ' + p + " 節<small>" + App.PERIOD_TIMES[p] + "</small></div>";
      for (var i = 0; i < days.length; i++) html += '<div class="tt-cell" style="grid-area:' + (p + 1) + "/" + (i + 2) + '"></div>';
    }
    // 課程方塊：grid-row 從開始節次跨到結束節次；並排時用寬度和左邊距分欄
    blocks.forEach(function (b) {
      var c = b.course;
      var col = days.indexOf(b.day) + 2;
      var width = 100 / b.lanes;
      var style = "grid-row:" + (b.start + 1) + "/" + (b.end + 2) + ";grid-column:" + col +
        ";width:calc(" + width + "% - 4px);margin-left:calc(" + width * b.lane + "% + 2px)";
      var periods = b.start === b.end ? "第 " + b.start + " 節" : "第 " + b.start + "-" + b.end + " 節";
      html += '<button type="button" class="slot' + (b.lanes > 1 && c.has_conflict ? " is-conflict" : "") + (b.lanes > 2 ? " is-narrow" : "") + '" style="' + style +
        '" data-action="detail" data-id="' + esc(c.id) + '" title="' + esc(c.name + "｜" + periods + "｜" + (c.classroom || "未排定教室")) + '">' +
        "<strong>" + esc(c.name) + "</strong><small>" + esc(c.classroom || "未排定教室") + "</small>" +
        (c.weeks !== "全18週" ? "<small>" + esc(c.weeks) + "</small>" : "") + "</button>";
    });
    tt.innerHTML = html;
  }

  /** 預選清單：一門課一列，第二行是上課時間與教室，第三行是課別、班級、教師 */
  function renderWishlistTable(items) {
    var body = $("#wishlistBody");
    if (!items.length) {
      body.innerHTML = '<tr><td colspan="3" class="empty">尚未加入任何課程，請到「課程查詢」加入預選</td></tr>';
      return;
    }
    body.innerHTML = items.map(function (c) {
      return "<tr>" +
        '<td><button type="button" class="link-like" data-action="detail" data-id="' + esc(c.id) + '">' + esc(c.name) + "</button>" +
          (c.has_conflict ? '<span class="tag tag-danger">衝堂</span>' : "") +
          "<div>" + esc(App.formatTime(c.time_text)) + (c.weeks !== "全18週" ? "（" + esc(c.weeks) + "）" : "") + "・" + roomLink(c) + "</div>" +
          '<div class="muted">' + esc(App.shortCategory(c.category)) + "・" + esc(App.orDash(c.class_name)) + "・" + esc(App.orDash(c.teachers)) + "</div></td>" +
        '<td class="num">' + esc(c.credits) + "</td>" +
        '<td class="num no-print"><button type="button" class="btn btn-danger btn-sm" data-action="wishlist" data-id="' + esc(c.id) + '">移除</button></td></tr>';
    }).join("");
  }

  $("#printSchedule").addEventListener("click", function () { window.print(); });
  $("#clearSchedule").addEventListener("click", async function () {
    if (!state.wishlist.items.length) return App.toast("預選清單已經是空的");
    if (!(await App.confirmDialog("確定要清除全部 " + state.wishlist.items.length + " 門預選課程嗎？", { danger: true, okText: "清除" }))) return;
    try {
      applyWishlist(await API.clearWishlist());
      App.toast("已清除全部預選", "success");
      search();
    } catch (err) {
      App.toastError(err);
    }
  });

  // ======================================================================
  // 3. 課程比較（勾選的課存在 sessionStorage，切換頁面或重新整理都還在）
  // ======================================================================
  function loadCompare() {
    try { return JSON.parse(sessionStorage.getItem(COMPARE_KEY)) || []; } catch (e) { return []; }
  }
  function saveCompare() {
    try { sessionStorage.setItem(COMPARE_KEY, JSON.stringify(state.compare)); } catch (e) { /* 忽略 */ }
    updateCompareBar();
  }
  function addCompare(id, name) {
    if (state.compare.some(function (x) { return x.id === id; })) return true;
    if (state.compare.length >= MAX_COMPARE) {
      App.toast("最多只能比較 " + MAX_COMPARE + " 門課", "error");
      return false;
    }
    state.compare.push({ id: id, name: name });
    saveCompare();
    return true;
  }
  function removeCompare(id) {
    state.compare = state.compare.filter(function (x) { return x.id !== id; });
    saveCompare();
    var box = document.querySelector('#courseTableBody [data-action="compare"][data-id="' + id + '"]');
    if (box) box.checked = false;
  }
  function updateCompareBar() {
    var n = state.compare.length;
    $("#compareBadge").textContent = n;
    $("#compareBarText").textContent = "比較清單（" + n + "／" + MAX_COMPARE + "）：" +
      (n ? state.compare.map(function (x) { return x.name; }).join("、") : "尚未勾選課程");
  }

  /** 並排比較表：一列一個欄位、一欄一門課 */
  async function renderCompare() {
    var box = $("#compareBox");
    if (!state.compare.length) {
      box.innerHTML = '<p class="empty-text">尚未選擇課程，請到「課程查詢」勾選要比較的課程。</p>';
      return;
    }
    try {
      var data = await API.compareCourses(state.compare.map(function (x) { return x.id; }));
      data.not_found.forEach(removeCompare); // 已被刪除的課從比較清單拿掉
      var rows = [
        ["課號", function (c) { return esc(c.course_no); }],
        ["課程名稱", function (c) { return "<strong>" + esc(c.name) + "</strong>" + statusTags(c) + '<div class="muted">' + esc(c.name_en || "") + "</div>"; }],
        ["開課系所", function (c) { return esc(c.department) + "（" + esc(App.orDash(c.division)) + "）"; }],
        ["開課班級", function (c) { return esc(App.orDash(c.class_name)); }],
        ["授課教師", function (c) { return esc(App.orDash(c.teachers)); }],
        ["學分", function (c) { return esc(c.credits); }],
        ["課別", function (c) { return esc(App.orDash(c.category)); }],
        ["上課時間", function (c) { return esc(App.formatTime(c.time_text)); }],
        ["上課週次", function (c) { return esc(c.weeks); }],
        ["教室", roomLink],
        ["修課人數", function (c) { return esc(App.orDash(c.enrolled)); }],
        ["與預選衝堂", function (c) {
          return c.conflict ? '<span class="tag tag-danger">會衝堂</span>' : '<span class="tag tag-success">不衝堂</span>';
        }],
        ["修課限制", function (c) { return esc(App.orDash(c.restriction)); }],
        ["課程摘要", function (c) { return esc(App.orDash(c.summary)); }],
        ["操作", function (c) {
          return '<div class="actions-row">' + wishlistButton(c) +
            '<button type="button" class="btn btn-outline btn-sm" data-action="uncompare" data-id="' + esc(c.id) + '">移出比較</button></div>';
        }]
      ];
      box.innerHTML = '<table class="data-table compare-table"><tbody>' + rows.map(function (row) {
        return "<tr><th>" + row[0] + "</th>" + data.items.map(function (c) { return "<td>" + row[1](c) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table>";
    } catch (err) {
      App.toastError(err, "比較失敗");
    }
  }

  $("#startCompare").addEventListener("click", function () {
    if (!state.compare.length) return App.toast("請先勾選要比較的課程", "error");
    shell.switchTo("course-compare");
  });
  $("#backToSearch").addEventListener("click", function () { shell.switchTo("course-search"); });
  $("#clearCompare").addEventListener("click", function () {
    state.compare.slice().forEach(function (x) { removeCompare(x.id); });
    renderCompare();
  });

  // ======================================================================
  // 4. 課程詳情
  // ======================================================================
  async function openDetail(id) {
    try {
      var c = await API.getCourse(id);
      state.detail = c;
      $("#detailCourseNo").textContent = "課號：" + App.orDash(c.course_no) + "　系統序號：" + c.id;
      $("#detailTitle").textContent = c.name;
      $("#detailNameEn").textContent = c.name_en || "";
      var status = c.cancelled ? '<span class="tag tag-danger">停開</span>'
        : c.in_wishlist ? '<span class="tag tag-success">已在預選清單</span>' + (c.conflict ? '<span class="tag tag-danger">與其他預選課衝堂</span>' : "")
        : c.conflict ? '<span class="tag tag-danger">與預選清單衝堂</span>' : '<span class="tag tag-muted">未預選</span>';
      var rows = [
        ["學期", esc(c.semester), "開課系所", esc(c.department) + "（" + esc(App.orDash(c.division)) + "）"],
        ["開課班級", esc(App.orDash(c.class_name)), "年級", esc(App.orDash(c.grade))],
        ["授課教師", esc(App.orDash(c.teachers)), "學分", esc(c.credits)],
        ["課別", esc(App.orDash(c.category)), "修課人數", esc(App.orDash(c.enrolled))],
        ["上課時間", esc(App.formatTime(c.time_text)), "上課週次", esc(c.weeks)],
        ["教室", esc(App.orDash(c.classroom)) + ' <span class="muted" id="detailRoomInfo"></span>', "", ""],
        ["預選狀態", status, "", ""]
      ];
      $("#detailTable").innerHTML = "<tbody>" + rows.map(function (r) {
        return "<tr><th>" + r[0] + "</th><td" + (r[2] ? "" : ' colspan="3"') + ">" + r[1] + "</td>" +
          (r[2] ? "<th>" + r[2] + "</th><td>" + r[3] + "</td>" : "") + "</tr>";
      }).join("") + "</tbody>";
      $("#detailRestriction").textContent = c.restriction || "無";
      $("#detailSummary").textContent = c.summary || "暫無課程摘要";

      var wishBtn = $("#detailWishlistBtn");
      wishBtn.textContent = c.in_wishlist ? "移除預選" : "加入預選";
      wishBtn.className = c.in_wishlist ? "btn btn-danger" : "btn";
      wishBtn.disabled = c.cancelled && !c.in_wishlist;
      $("#detailMapBtn").disabled = !c.classroom;
      App.openModal("courseModal");

      // 教室在哪棟幾樓（非同步補上，不擋住視窗開啟）
      if (c.classroom) {
        var rooms = (await API.getRooms(c.classroom)).items;
        var info = $("#detailRoomInfo");
        if (info) info.textContent = "（" + rooms.map(roomLocationText).join("、") + "）";
      }
    } catch (err) {
      App.toastError(err, "無法載入課程詳情");
    }
  }

  /** 教室位置的文字：學思樓 6F／樂育樓／（無對應大樓） */
  function roomLocationText(r) {
    if (r.room_type === "special") return r.code;
    if (!r.building_name) return r.code + " 無對應大樓";
    return r.building_name + (r.floor ? " " + r.floor + "F" : "");
  }

  $("#detailWishlistBtn").addEventListener("click", function () { if (state.detail) toggleWishlist(state.detail.id); });
  $("#detailCompareBtn").addEventListener("click", function () {
    if (state.detail && addCompare(state.detail.id, state.detail.name)) {
      App.toast("已加入比較清單（" + state.compare.length + "／" + MAX_COMPARE + "）", "success");
      search();
    }
  });
  $("#detailMapBtn").addEventListener("click", function () { if (state.detail) openMap(state.detail); });

  // ======================================================================
  // 5. 教室位置與校本部示意圖
  // ======================================================================
  async function openMapById(id) {
    try {
      openMap(await API.getCourse(id));
    } catch (err) {
      App.toastError(err);
    }
  }

  async function openMap(course) {
    try {
      if (!state.buildings) state.buildings = await API.getBuildings();
      var rooms = (await API.getRooms(course.classroom)).items;
      $("#mapCourse").textContent = course.name;
      $("#mapTeacher").textContent = App.orDash(course.teachers);
      $("#mapTime").textContent = App.formatTime(course.time_text);
      $("#mapRooms").innerHTML = rooms.map(function (r) {
        return "<div><strong>" + esc(r.code) + "</strong>　" + esc(roomLocationText(r)) + "</div>";
      }).join("");
      var targets = rooms.filter(function (r) { return r.has_location; }).map(function (r) { return r.building_id; });
      drawMap(targets);
      App.closeModal("courseModal");
      App.openModal("mapModal");
    } catch (err) {
      App.toastError(err, "無法載入教室位置");
    }
  }

  // 學校校本部地圖（frontend/images/campus-map.jpg，原圖 3515×2665）。
  // SVG 座標用「圖寬 = 100」的比例，大樓座標（x、y 是百分比）直接換算；只顯示中間的校園範圍。
  var MAP_W = 100;
  var MAP_H = 100 * 2665 / 3515;
  var MAP_VIEW = { x: 2, y: MAP_H * 0.19, w: 96, h: MAP_H * 0.62 };

  /** 畫地圖：底圖 + 上課大樓的紅圈與名稱（大樓編號的位置取自同一張地圖的量測值） */
  function drawMap(targetIds) {
    var svg = $("#campusMap");
    svg.setAttribute("viewBox", [MAP_VIEW.x, MAP_VIEW.y, MAP_VIEW.w, MAP_VIEW.h].join(" "));
    var html = '<image href="images/campus-map.jpg" x="0" y="0" width="' + MAP_W + '" height="' + MAP_H + '"></image>';
    state.buildings.forEach(function (b) {
      if (targetIds.indexOf(b.id) < 0) return;
      var cx = b.x;
      var cy = b.y * MAP_H / 100;
      html += '<circle class="map-ring" cx="' + cx + '" cy="' + cy + '" r="2.4"></circle>' +
        '<circle class="map-ring-outer" cx="' + cx + '" cy="' + cy + '" r="3.6"></circle>' +
        '<text class="map-label" x="' + cx + '" y="' + (cy - 4.4) + '" text-anchor="middle">' + esc(b.name) + "</text>";
    });
    svg.setAttribute("aria-label", "校本部地圖" + (targetIds.length ? "，紅圈為上課大樓" : "，此課程教室沒有對應的大樓"));
    svg.innerHTML = html;
  }

  // ======================================================================
  // 初始化
  // ======================================================================
  try {
    await loadFilters();
    updateCompareBar();
    await refreshWishlist();
    await search();
  } catch (err) {
    App.toastError(err, "載入失敗");
  }
});
