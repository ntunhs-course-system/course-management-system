/**
 * 前端 API 服務層：所有對後端的請求都從這裡出去（window.CourseAPI）。
 *
 * - 後端用 cookie session（sid），同一個網站開啟時瀏覽器會自動帶上
 * - 回傳值就是後端的 JSON（欄位名稱見 docs/API.md），這裡不做欄位改名，避免前後端對不起來
 * - 失敗時丟出 ApiError，前端用 err.code 判斷、err.message 顯示
 * - 登入逾時 / 被停用時，自動跳回登入頁
 */
(function () {
  "use strict";

  var TIMEOUT_MS = 15000;

  /** 後端錯誤：code 是固定的錯誤代碼，extra 是額外欄位（例如 retry_after） */
  class ApiError extends Error {
    constructor(code, message, status, extra) {
      super(message || code);
      this.name = "ApiError";
      this.code = code;
      this.status = status;
      this.extra = extra || {};
    }
  }

  // 這些錯誤代表登入狀態已失效，要回到登入頁
  var LOGOUT_CODES = { NOT_LOGGED_IN: "請先登入", SESSION_EXPIRED: "登入已逾時，請重新登入", ACCOUNT_DISABLED: "帳號已被停用" };

    // CSRF Token 只保存在目前頁面的記憶體中，不放進 localStorage
  var csrfToken = null;
  var csrfTokenPromise = null;

  // 取得目前 Session 對應的 CSRF Token
  async function getCsrfToken() {
    if (csrfToken) return csrfToken;

    // 避免多個請求同時要求 Token
    if (!csrfTokenPromise) {
      csrfTokenPromise = (async function () {
        var controller = new AbortController();
        var timer = setTimeout(function () {
          controller.abort();
        }, TIMEOUT_MS);

        try {
          var response = await fetch("/api/auth/csrf", {
            method: "GET",
            headers: { Accept: "application/json" },
            credentials: "same-origin",
            signal: controller.signal
          });

          var text = await response.text();
          var data = text ? JSON.parse(text) : {};

          if (!response.ok || !data.csrfToken) {
            var err = (data && data.error) || {};
            throw new ApiError(
              err.code || "CSRF_TOKEN_ERROR",
              err.message || "無法取得 CSRF 驗證碼",
              response.status
            );
          }

          csrfToken = data.csrfToken;
          return csrfToken;
        } catch (e) {
          if (e instanceof ApiError) throw e;

          if (e.name === "AbortError") {
            throw new ApiError("TIMEOUT", "取得驗證碼逾時，請稍後再試", 0);
          }

          throw new ApiError(
            "CSRF_TOKEN_ERROR",
            "無法取得 CSRF 驗證碼，請重新整理頁面",
            0
          );
        } finally {
          clearTimeout(timer);
        }
      })().finally(function () {
        csrfTokenPromise = null;
      });
    }

    return csrfTokenPromise;
  }
  function isLoginPage() {
    return location.pathname === "/" || /index(\.html)?$/i.test(location.pathname);
  }

  /** 發送請求並解析 JSON；修改資料時自動附加 CSRF Token */
  async function request(path, options) {
    options = options || {};

    var method = String(options.method || "GET").toUpperCase();
    var controller = new AbortController();
    var timer = setTimeout(function () {
      controller.abort();
    }, TIMEOUT_MS);

    var init = {
      method: method,
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      signal: controller.signal
    };

    if (options.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }

    var response;
    var data;

    try {
      // GET、HEAD、OPTIONS 不需要 CSRF Token
      if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
        init.headers["X-CSRF-Token"] = await getCsrfToken();
      }

      response = await fetch("/api" + path, init);
      var text = await response.text();
      data = text ? JSON.parse(text) : {};
    } catch (e) {
      if (e instanceof ApiError) throw e;

      if (e.name === "AbortError") {
        throw new ApiError("TIMEOUT", "請求逾時，請稍後再試", 0);
      }

      throw new ApiError(
        "NETWORK_ERROR",
        "無法連線到伺服器，請確認後端已啟動（npm start）",
        0
      );
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      var err = (data && data.error) || {};
      var code = err.code || "INTERNAL_ERROR";
      var extra = Object.assign({}, err);

      delete extra.code;
      delete extra.message;

      // Token 失效時清除快取，下次請求重新取得
      if (code === "CSRF_INVALID") {
        csrfToken = null;
      }

      if (response.status === 401 && LOGOUT_CODES[code] && !isLoginPage()) {
        location.href = "index.html?reason=" + encodeURIComponent(code);
      }

      throw new ApiError(
        code,
        err.message || "請求失敗（" + response.status + "）",
        response.status,
        extra
      );
    }

    // 登入、登出、修改密碼會更換或銷毀 Session，
    // 舊 Token 不再適用，下次修改資料時會重新取得
    if (
      (path === "/auth/login" && method === "POST") ||
      (path === "/auth/logout" && method === "POST") ||
      (path === "/auth/password" && method === "PUT")
    ) {
      csrfToken = null;
    }

    return data;
  }
  
  /** 物件轉 query string，空值不帶 */
  function query(params) {
    var qs = new URLSearchParams();
    Object.keys(params || {}).forEach(function (key) {
      var v = params[key];
      if (v !== undefined && v !== null && v !== "") qs.set(key, String(v));
    });
    var s = qs.toString();
    return s ? "?" + s : "";
  }

  var enc = encodeURIComponent;

  window.CourseAPI = {
    ApiError: ApiError,
    LOGOUT_CODES: LOGOUT_CODES,

    // ---------- 登入與個人帳號 ----------
    login: function (username, password) {
      return request("/auth/login", { method: "POST", body: { username: username, password: password } })
        .then(function (res) { return res.user; });
    },
    logout: function () { return request("/auth/logout", { method: "POST", body: {} }); },
    me: function () { return request("/auth/me"); },
    changePassword: function (current, next) {
      return request("/auth/password", { method: "PUT", body: { current_password: current, new_password: next } });
    },
    updateProfile: function (email) { return request("/auth/profile", { method: "PUT", body: { email: email } }); },

    // ---------- 課程 ----------
    getFilters: function (semester) { return request("/courses/filters" + query({ semester: semester })); },
    searchCourses: function (params) { return request("/courses" + query(params)); },
    getCourse: function (id) { return request("/courses/" + enc(id)); },
    compareCourses: function (ids) { return request("/courses/compare" + query({ ids: ids.join(",") })); },

    // ---------- 教室與地圖 ----------
    getBuildings: function () { return request("/rooms/buildings"); },
    getRooms: function (classroomText) { return request("/rooms" + query({ codes: classroomText })); },

    // ---------- 預選清單（每個異動都回傳最新的清單摘要） ----------
    getWishlist: function () { return request("/wishlist"); },
    addToWishlist: function (id) { return request("/wishlist", { method: "POST", body: { course_id: String(id) } }); },
    removeFromWishlist: function (id) { return request("/wishlist/" + enc(id), { method: "DELETE" }); },
    clearWishlist: function () { return request("/wishlist", { method: "DELETE" }); },

    // ---------- 管理者：帳號 ----------
    adminListUsers: function (params) { return request("/admin/users" + query(params)); },
    adminCreateUser: function (data) { return request("/admin/users", { method: "POST", body: data }); },
    adminUpdateUser: function (id, data) { return request("/admin/users/" + enc(id), { method: "PATCH", body: data }); },
    adminResetPassword: function (id, password) {
      return request("/admin/users/" + enc(id) + "/reset-password", { method: "POST", body: { new_password: password } });
    },

    // ---------- 管理者：課程 ----------
    adminCreateCourse: function (data) { return request("/admin/courses", { method: "POST", body: data }); },
    adminUpdateCourse: function (id, data) { return request("/admin/courses/" + enc(id), { method: "PATCH", body: data }); },
    adminDeleteCourse: function (id) { return request("/admin/courses/" + enc(id), { method: "DELETE" }); },
    adminImportCourses: function (rows, dryRun) {
      return request("/admin/courses/import" + (dryRun ? "?dry_run=1" : ""), { method: "POST", body: { rows: rows } });
    }
  };
})();
