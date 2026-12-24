/**
 * 淺色 / 深色模式
 * 放在 <head> 最前面同步載入，在畫面出現前就套用主題，避免閃一下白色。
 * 順序：使用者上次的選擇（localStorage）→ 作業系統的深色設定 → 淺色。
 * 頁面上有 data-theme-toggle 屬性的按鈕，點了就切換。
 */
(function () {
  "use strict";
  var KEY = "theme";
  var root = document.documentElement;

  function saved() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  function apply(theme) {
    root.setAttribute("data-theme", theme);
    var buttons = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < buttons.length; i++) {
      // 按鈕上顯示「切換後」的模式
      buttons[i].textContent = theme === "dark" ? "☀ 淺色模式" : "☾ 深色模式";
      buttons[i].setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
    }
  }

  var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  apply(saved() || (prefersDark ? "dark" : "light"));

  document.addEventListener("DOMContentLoaded", function () {
    apply(root.getAttribute("data-theme"));
    document.addEventListener("click", function (event) {
      if (!event.target.closest("[data-theme-toggle]")) return;
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      try { localStorage.setItem(KEY, next); } catch (e) { /* 無痕模式存不了就算了 */ }
      apply(next);
    });
  });
})();
