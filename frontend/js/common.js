/**
 * 各頁共用的前端工具（window.App）
 *   - 小工具：$、escapeHtml、toast、對話框、確認視窗、分頁、下拉選單、多選下拉
 *   - initShell()：學生頁與管理者頁共用的外框（登入檢查、標題列、側欄切換、閒置登出）
 *   - initAccountSection()：「個人帳號」頁（基本資料、電子郵件、修改密碼）
 */
(function () {
  "use strict";

  var API = window.CourseAPI;

  // 節次與時間（依學校課程查詢系統）
  var PERIOD_TIMES = {
    1: "08:10-09:00", 2: "09:10-10:00", 3: "10:10-11:00", 4: "11:10-12:00",
    5: "12:40-13:30", 6: "13:40-14:30", 7: "14:40-15:30", 8: "15:40-16:30",
    9: "16:40-17:30", 10: "17:40-18:30", 11: "18:35-19:25", 12: "19:30-20:20",
    13: "20:25-21:15", 14: "21:20-22:10"
  };
  var DAY_NAMES = { 1: "一", 2: "二", 3: "三", 4: "四", 5: "五", 6: "六", 7: "日" };
  var IDLE_LIMIT_MS = 15 * 60 * 1000; // 閒置 15 分鐘自動登出

  function $(selector, root) { return (root || document).querySelector(selector); }
  function $$(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }

  /** 放進 innerHTML 的文字一律先跳脫，避免 XSS */
  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /**
   * 上課時間顯示用：「一 9-10、三 2」→「週一 9-10、週三 2」
   * （只寫「一」很容易被看成破折號）
   */
  function formatTime(text) {
    if (!text) return "—";
    return String(text).replace(/(^|、)([一二三四五六日])\s*/g, "$1週$2 ");
  }

  /** 空值顯示成「—」 */
  function orDash(value) {
    return value === null || value === undefined || value === "" ? "—" : value;
  }

  // ---------- 右下角提示訊息 ----------
  function toast(message, type) {
    var box = $("#toastBox");
    if (!box) {
      box = document.createElement("div");
      box.id = "toastBox";
      box.className = "toast-box";
      box.setAttribute("role", "status");
      box.setAttribute("aria-live", "polite");
      document.body.appendChild(box);
    }
    var el = document.createElement("div");
    el.className = "toast" + (type ? " is-" + type : "");
    el.textContent = message;
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove(); // 最多同時顯示 3 則
    setTimeout(function () { el.remove(); }, 3000);
  }

  /** 顯示錯誤訊息（ApiError 或一般錯誤） */
  function toastError(err, fallback) {
    toast((err && err.message) || fallback || "操作失敗", "error");
  }

  // ---------- 對話框 ----------
  function openModal(id) {
    var modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add("is-open");
    var focusTarget = $("input:not([type=hidden]), select, textarea, .modal-close", modal);
    if (focusTarget) focusTarget.focus();
  }

  function closeModal(id) {
    var modal = document.getElementById(id);
    if (modal) modal.classList.remove("is-open");
  }

  // 有 data-close-modal 的按鈕、點對話框外圍、按 Esc 都可以關閉
  document.addEventListener("click", function (event) {
    var closer = event.target.closest("[data-close-modal]");
    if (closer) closeModal(closer.getAttribute("data-close-modal"));
    else if (event.target.classList.contains("modal") && !event.target.hasAttribute("data-locked")) {
      event.target.classList.remove("is-open");
    }
  });
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    $$(".modal.is-open").forEach(function (m) {
      if (!m.hasAttribute("data-locked")) m.classList.remove("is-open");
    });
  });

  /**
   * 確認視窗（取代瀏覽器的 confirm）。回傳 Promise<boolean>。
   *   options.danger = true 時確認按鈕顯示成紅色
   */
  function confirmDialog(message, options) {
    options = options || {};
    var modal = $("#confirmModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "confirmModal";
      modal.className = "modal";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.innerHTML =
        '<div class="modal-dialog is-narrow">' +
        '  <div class="modal-head"><h2 id="confirmTitle">確認</h2></div>' +
        '  <div class="modal-body"><p id="confirmMessage" class="confirm-message"></p></div>' +
        '  <div class="modal-foot">' +
        '    <button type="button" class="btn btn-outline" data-answer="no">取消</button>' +
        '    <button type="button" class="btn" data-answer="yes">確定</button>' +
        "  </div></div>";
      document.body.appendChild(modal);
    }
    $("#confirmTitle", modal).textContent = options.title || "確認";
    $("#confirmMessage", modal).textContent = message;
    var yes = $('[data-answer="yes"]', modal);
    yes.className = "btn" + (options.danger ? " btn-danger" : "");
    yes.textContent = options.okText || "確定";
    modal.classList.add("is-open");
    yes.focus();

    return new Promise(function (resolve) {
      function finish(answer) {
        modal.classList.remove("is-open");
        modal.removeEventListener("click", onClick);
        resolve(answer);
      }
      function onClick(event) {
        var btn = event.target.closest("[data-answer]");
        if (btn) finish(btn.getAttribute("data-answer") === "yes");
        else if (event.target === modal) finish(false);
      }
      modal.addEventListener("click", onClick);
    });
  }

  // ---------- 下拉選單與分頁 ----------

  /** 重新填入下拉選單；items 可以是字串或 { value, label }，firstLabel 是「全部」那一項 */
  function fillSelect(select, items, firstLabel) {
    var keep = select.value;
    select.innerHTML = "";
    if (firstLabel !== undefined) select.appendChild(new Option(firstLabel, ""));
    items.forEach(function (item) {
      var value = typeof item === "object" ? item.value : item;
      var label = typeof item === "object" ? item.label : item;
      select.appendChild(new Option(label, value));
    });
    if ($$("option", select).some(function (o) { return o.value === keep; })) select.value = keep;
  }

  /**
   * 多選下拉：把一個空的 <div> 變成「按鈕 + 勾選清單」。
   *   const ms = multiSelect(el, { allLabel: '全部' });
   *   ms.setOptions([{ value, label }, ...])   設定選項（保留仍然存在的已選項目）
   *   ms.values()                             已選的 value 陣列（沒選＝全部）
   *   ms.clear()                              清除已選
   * 選項改變時會在 el 上觸發 change 事件。
   */
  function multiSelect(el, opts) {
    opts = opts || {};
    var allLabel = opts.allLabel || "全部";
    var options = [];
    var selected = [];
    el.classList.add("ms");
    el.innerHTML = '<button type="button" class="ms-btn" aria-haspopup="listbox" aria-expanded="false"></button>' +
      '<div class="ms-panel" hidden><div class="ms-tools">' +
      '<button type="button" class="btn btn-outline btn-sm" data-ms="all">全選</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-ms="none">清除</button></div><div class="ms-list"></div></div>';
    var btn = $(".ms-btn", el);
    var panel = $(".ms-panel", el);
    var listEl = $(".ms-list", el);
    if (opts.labelledBy) btn.setAttribute("aria-labelledby", opts.labelledBy + " " + (btn.id = el.id + "Btn"));

    /** 按鈕上的文字：全部／選一個時顯示該項目／選多個時顯示「已選 N 項」（滑鼠移上去看完整清單） */
    function refreshButton() {
      var labels = options.filter(function (o) { return selected.indexOf(o.value) >= 0; }).map(function (o) { return o.label; });
      btn.textContent = labels.length === 0 ? allLabel : labels.length === 1 ? labels[0] : "已選 " + labels.length + " 項";
      btn.title = labels.join("、");
      btn.classList.toggle("has-value", labels.length > 0);
    }
    function render() {
      listEl.innerHTML = options.map(function (o) {
        return '<label class="ms-option"><input type="checkbox" value="' + escapeHtml(o.value) + '"' +
          (selected.indexOf(o.value) >= 0 ? " checked" : "") + "> " + escapeHtml(o.label) + "</label>";
      }).join("");
      refreshButton();
    }
    function emit() { refreshButton(); el.dispatchEvent(new Event("change")); }
    function setOpen(open) {
      panel.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    }

    btn.addEventListener("click", function () { setOpen(panel.hidden); });
    listEl.addEventListener("change", function (event) {
      var v = event.target.value;
      selected = event.target.checked ? selected.concat(v) : selected.filter(function (x) { return x !== v; });
      emit();
    });
    panel.addEventListener("click", function (event) {
      var tool = event.target.closest("[data-ms]");
      if (!tool) return;
      selected = tool.getAttribute("data-ms") === "all" ? options.map(function (o) { return o.value; }) : [];
      render();
      emit();
    });
    // 點外面或按 Esc 收起來
    document.addEventListener("click", function (event) { if (!el.contains(event.target)) setOpen(false); });
    el.addEventListener("keydown", function (event) { if (event.key === "Escape") { setOpen(false); btn.focus(); } });

    return {
      setOptions: function (items) {
        options = items.map(function (i) {
          return typeof i === "object" ? { value: String(i.value), label: i.label } : { value: String(i), label: String(i) };
        });
        selected = selected.filter(function (v) { return options.some(function (o) { return o.value === v; }); });
        render();
      },
      values: function () { return selected.slice(); },
      clear: function () { selected = []; render(); }
    };
  }

  /** 課別簡寫：「專業選修(系所)」→「專業選修」（表格裡比較省空間） */
  function shortCategory(category) {
    return category ? String(category).replace(/\(.*\)$/, "") : "—";
  }

  /**
   * 畫分頁列：「第 x／y 頁（共 n 筆）」＋ 上一頁、頁碼（最多 7 個）、下一頁
   *   onChange(page) 在使用者換頁時呼叫
   */
  function renderPagination(container, total, page, pageSize, onChange) {
    var pages = Math.max(1, Math.ceil(total / pageSize));
    var start = Math.max(1, Math.min(page - 3, pages - 6));
    var end = Math.min(pages, start + 6);
    var html = '<span>第 ' + page + "／" + pages + ' 頁</span><div class="pages">';
    html += '<button type="button" class="btn btn-outline" data-page="' + (page - 1) + '"' + (page <= 1 ? " disabled" : "") + ">上一頁</button>";
    for (var p = start; p <= end; p++) {
      html += '<button type="button" class="btn btn-outline' + (p === page ? " is-current" : "") + '" data-page="' + p + '"' +
        (p === page ? ' aria-current="page"' : "") + ">" + p + "</button>";
    }
    html += '<button type="button" class="btn btn-outline" data-page="' + (page + 1) + '"' + (page >= pages ? " disabled" : "") + ">下一頁</button></div>";
    container.innerHTML = html;
    container.onclick = function (event) {
      var btn = event.target.closest("[data-page]");
      if (btn && !btn.disabled) onChange(Number(btn.getAttribute("data-page")));
    };
  }

  // ---------- 頁面外框 ----------

  /**
   * 學生頁、管理者頁共用的初始化：
   *   1. 確認登入、身分正確（不對就導到正確頁面）
   *   2. 標題列顯示使用者、登出按鈕、閒置自動登出
   *   3. 側欄切換頁面，切換時呼叫 options.onSwitch(target)
   * 回傳目前登入的使用者。
   */
  async function initShell(options) {
    var user;
    try {
      user = await API.me();
    } catch (err) {
      location.href = "index.html";
      return null;
    }
    if (user.role !== options.role) {
      location.href = user.role === "admin" ? "admin.html" : "student.html";
      return null;
    }

    var nameEl = $("#topbarUser");
    if (nameEl) {
      nameEl.textContent = (user.display_name || user.username) + "（" +
        (user.role === "admin" ? "管理者" : user.department || "學生") + "）";
    }

    $("#logoutBtn").addEventListener("click", async function () {
      if (!(await confirmDialog("確定要登出系統嗎？", { okText: "登出" }))) return;
      try { await API.logout(); } catch (e) { /* 已經登出也沒關係 */ }
      location.href = "index.html";
    });

    // 側欄切換
    var titleEl = $("#pageTitle");
    function switchTo(target) {
      $$(".menu-item").forEach(function (m) { m.classList.toggle("active", m.dataset.target === target); });
      $$(".page-section").forEach(function (s) { s.classList.toggle("active", s.id === target); });
      var menu = $('.menu-item[data-target="' + target + '"]');
      if (titleEl && menu) titleEl.textContent = menu.dataset.title || menu.textContent.trim();
      if (options.onSwitch) options.onSwitch(target);
    }
    $$(".menu-item").forEach(function (item) {
      item.addEventListener("click", function () { switchTo(item.dataset.target); });
    });

    startIdleLogout();
    initAccountSection(user);
    return { user: user, switchTo: switchTo };
  }

  /** 閒置太久自動登出（真正的登入期限由後端控制，這裡是前端的貼心提醒） */
  function startIdleLogout() {
    var timer = null;
    function reset() {
      clearTimeout(timer);
      timer = setTimeout(async function () {
        try { await API.logout(); } catch (e) { /* 忽略 */ }
        location.href = "index.html?reason=IDLE";
      }, IDLE_LIMIT_MS);
    }
    ["mousemove", "mousedown", "keydown", "scroll", "touchstart"].forEach(function (evt) {
      document.addEventListener(evt, reset, { passive: true });
    });
    reset();
  }

  // ---------- 個人帳號 ----------

  /** 填入基本資料、綁定「修改電子郵件」與「修改密碼」表單 */
  function initAccountSection(user) {
    function showProfile(u) {
      var map = {
        accUsername: u.username, accName: u.display_name, accDepartment: u.department,
        accRole: u.role === "admin" ? "管理者" : "學生", accCreated: u.created_at, accLastLogin: u.last_login_at
      };
      Object.keys(map).forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.textContent = orDash(map[id]);
      });
      var email = $("#accEmail");
      if (email) email.value = u.email || "";
    }
    showProfile(user);

    var profileForm = $("#profileForm");
    if (profileForm) {
      profileForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        try {
          showProfile(await API.updateProfile($("#accEmail").value.trim()));
          toast("電子郵件已更新", "success");
        } catch (err) {
          toastError(err, "更新失敗");
        }
      });
    }

    var pwdForm = $("#passwordForm");
    if (pwdForm) {
      pwdForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        var msg = $("#passwordMessage");
        var current = $("#pwdCurrent").value;
        var next = $("#pwdNew").value;
        msg.className = "form-message is-error";
        if (next !== $("#pwdConfirm").value) { msg.textContent = "兩次輸入的新密碼不一致"; return; }
        try {
          await API.changePassword(current, next);
          pwdForm.reset();
          msg.className = "form-message is-success";
          msg.textContent = "密碼已更新，其他裝置的登入已被登出。";
          // 必須改密碼的帳號改完後，解除鎖定
          var lock = $("#mustChangeNotice");
          if (lock) lock.hidden = true;
        } catch (err) {
          msg.textContent = err.message;
        }
      });
    }

    // 管理者重設過密碼（或新帳號）：第一次登入要先改密碼
    if (user.must_change_password) {
      var notice = $("#mustChangeNotice");
      if (notice) notice.hidden = false;
      var accountMenu = $('.menu-item[data-target="account"]');
      if (accountMenu) setTimeout(function () { accountMenu.click(); }, 0);
      toast("請先修改密碼後再使用系統", "error");
    }
  }

  window.App = {
    PERIOD_TIMES: PERIOD_TIMES,
    DAY_NAMES: DAY_NAMES,
    $: $,
    $$: $$,
    escapeHtml: escapeHtml,
    orDash: orDash,
    formatTime: formatTime,
    toast: toast,
    toastError: toastError,
    openModal: openModal,
    closeModal: closeModal,
    confirmDialog: confirmDialog,
    fillSelect: fillSelect,
    renderPagination: renderPagination,
    multiSelect: multiSelect,
    shortCategory: shortCategory,
    initShell: initShell
  };
})();
