/**
 * 登入頁（index.html）
 *   - 已經登入就直接進入對應的頁面
 *   - 驗證碼、記住帳號（只記帳號，不記密碼）
 *   - 依後端錯誤代碼顯示對應訊息
 */
document.addEventListener("DOMContentLoaded", function () {
  "use strict";

  var API = window.CourseAPI;
  var $ = window.App.$;
  var form = $("#loginForm");
  var message = $("#loginMessage");
  var accountInput = $("#account");
  var passwordInput = $("#password");
  var captchaInput = $("#captcha");
  var captchaCode = $("#captchaCode");
  var remember = $("#rememberAccount");

  // 從其他頁被踢回來時顯示原因
  var REASONS = Object.assign({ IDLE: "您已閒置超過 15 分鐘，系統已自動登出" }, API.LOGOUT_CODES);
  var reason = new URLSearchParams(location.search).get("reason");
  if (reason && REASONS[reason]) showMessage(REASONS[reason], "error");

  function showMessage(text, type) {
    message.textContent = text;
    message.className = "form-message" + (type ? " is-" + type : "");
  }

  function goHome(user) {
    location.href = user.role === "admin" ? "admin.html" : "student.html";
  }

  function newCaptcha() {
    captchaCode.textContent = String(Math.floor(1000 + Math.random() * 9000));
    captchaInput.value = "";
  }
  newCaptcha();
  $("#refreshCaptcha").addEventListener("click", newCaptcha);

  // 記住帳號
  try {
    var saved = localStorage.getItem("savedAccount");
    if (saved) { accountInput.value = saved; remember.checked = true; }
  } catch (e) { /* 無痕模式 */ }

  // 已經登入就不用再登一次
  API.me().then(goHome).catch(function () { /* 沒登入，留在登入頁 */ });

  $("#forgotPassword").addEventListener("click", function () {
    showMessage("請聯繫系統管理者（教務處課務組）重設密碼，重設後第一次登入需修改密碼。");
  });

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    var username = accountInput.value.trim();
    var password = passwordInput.value;
    if (!username) return showMessage("請輸入帳號", "error");
    if (!password) return showMessage("請輸入密碼", "error");
    if (captchaInput.value.trim() !== captchaCode.textContent) {
      newCaptcha();
      return showMessage("驗證碼錯誤，請重新輸入", "error");
    }

    showMessage("登入中…");
    try {
      var user = await API.login(username, password);
      try {
        if (remember.checked) localStorage.setItem("savedAccount", username);
        else localStorage.removeItem("savedAccount");
      } catch (e) { /* 無痕模式 */ }
      showMessage(user.must_change_password ? "登入成功，請先修改密碼…" : "登入成功，正在進入系統…", "success");
      goHome(user);
    } catch (err) {
      newCaptcha();
      passwordInput.value = "";
      if (err.code === "ACCOUNT_LOCKED") {
        showMessage("錯誤次數過多，請 " + Math.ceil((err.extra.retry_after || 900) / 60) + " 分鐘後再試", "error");
      } else {
        showMessage(err.message || "登入失敗", "error");
      }
    }
  });
});
