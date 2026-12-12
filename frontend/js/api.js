/**
 * 北護課程查詢系統 — 前端 API 服務層
 *
 * 所有對後端的 HTTP 請求都從這裡出去。
 * 後端使用 cookie session（名稱 sid），所以每次 fetch 都要帶 credentials: 'include'。
 *
 * 使用方式（在 script.js）：
 *   const user = await CourseAPI.login(username, password);
 *   const result = await CourseAPI.getCourses({ semester: '115-1', page: 1 });
 */
(function (global) {
  "use strict";

  const API_CONFIG = {
    BASE_URL: "/api",
    TIMEOUT_MS: 15000
  };

  class ApiError extends Error {
    constructor(code, message, status, extra) {
      super(message || code);
      this.name = "ApiError";
      this.code = code;
      this.status = status;
      this.extra = extra || {};
    }
  }

  async function httpRequest(endpoint, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), API_CONFIG.TIMEOUT_MS);

    const headers = Object.assign(
      { "Content-Type": "application/json", Accept: "application/json" },
      options.headers || {}
    );

    try {
      const response = await fetch(`${API_CONFIG.BASE_URL}${endpoint}`, {
        ...options,
        headers,
        credentials: "include",
        signal: controller.signal
      });

      const text = await response.text();
      const data = text ? JSON.parse(text) : {};

      if (!response.ok) {
        const err = data && data.error ? data.error : {};
        const code = err.code || "INTERNAL_ERROR";
        const message = err.message || `請求失敗 (${response.status})`;
        const extra = Object.assign({}, err);
        delete extra.code;
        delete extra.message;

        if (
          response.status === 401 &&
          (code === "NOT_LOGGED_IN" ||
            code === "SESSION_EXPIRED" ||
            code === "ACCOUNT_DISABLED")
        ) {
          try { sessionStorage.removeItem("ntunhs_current_user"); } catch (e) {}
          if (!/index\.html?$/i.test(location.pathname) && location.pathname !== "/") {
            const msg =
              code === "SESSION_EXPIRED"
                ? "登入已逾時，請重新登入"
                : code === "ACCOUNT_DISABLED"
                  ? "帳號已被停用"
                  : "請先登入";
            alert(msg);
            window.location.href = "index.html";
          }
        }

        throw new ApiError(code, message, response.status, extra);
      }

      return data;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      if (e && e.name === "AbortError") {
        throw new ApiError("TIMEOUT", "請求逾時，請稍後再試", 0);
      }
      throw new ApiError("NETWORK_ERROR", "無法連線到伺服器，請確認後端已啟動", 0);
    } finally {
      clearTimeout(timer);
    }
  }

  const WEEKDAY_LABEL = {
    1: "星期一", 2: "星期二", 3: "星期三", 4: "星期四",
    5: "星期五", 6: "星期六", 7: "星期日"
  };

  const GRADE_LABEL = {
    1: "一年級", 2: "二年級", 3: "三年級", 4: "四年級",
    5: "五年級", 6: "六年級", 7: "七年級"
  };

  function normalizeCourse(raw) {
    if (!raw || typeof raw !== "object") return null;

    let day = "";
    let period = "";
    const timeslots = Array.isArray(raw.timeslots) ? raw.timeslots : [];

    if (timeslots.length > 0) {
      const first = timeslots[0];
      day = WEEKDAY_LABEL[first.weekday] || "";
      period =
        first.start_period === first.end_period
          ? String(first.start_period)
          : `${first.start_period}-${first.end_period}`;
    }

    if (!day || !period) {
      const timeText = String(raw.time_text || "").trim();
      const m = /^([一二三四五六日])\s*([\d]+(?:-[\d]+)?)/.exec(timeText);
      if (m) {
        const map = { "一": "星期一", "二": "星期二", "三": "星期三", "四": "星期四", "五": "星期五", "六": "星期六", "日": "星期日" };
        day = map[m[1]] || "";
        period = m[2];
      }
    }

    const gradeNum = raw.grade != null ? Number(raw.grade) : null;

    return {
      id: String(raw.id),
      serialNo: String(raw.id),
      code: String(raw.course_no || ""),
      name: String(raw.name || ""),
      semester: String(raw.semester || ""),
      department: String(raw.department || ""),
      program: String(raw.division || "日間部"),
      grade: gradeNum != null && !Number.isNaN(gradeNum) ? (GRADE_LABEL[gradeNum] || String(gradeNum)) : "",
      gradeNum: gradeNum,
      className: String(raw.class_name || ""),
      teacher: String(raw.teachers || ""),
      credits: Number(raw.credits != null ? raw.credits : 0),
      type: String(raw.course_type || "選修"),
      day: day,
      period: period,
      timeText: String(raw.time_text || ""),
      classroom: String(raw.classroom || ""),
      students: Number(raw.enrolled != null ? raw.enrolled : 0),
      summary: String(raw.summary || "暫無課程摘要"),
      restriction: String(raw.restriction || "無"),
      timeslots: timeslots,
      has_conflict: Boolean(raw.has_conflict)
    };
  }

  const CourseAPI = {
    config: API_CONFIG,
    ApiError: ApiError,
    normalizeCourse: normalizeCourse,

    async login(username, password) {
      const res = await httpRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: username, password: password })
      });
      if (res.user) {
        sessionStorage.setItem("ntunhs_current_user", JSON.stringify(res.user));
      }
      return res.user;
    },

    async logout() {
      try {
        await httpRequest("/auth/logout", { method: "POST", body: "{}" });
      } catch (e) {}
      sessionStorage.removeItem("ntunhs_current_user");
    },

    async me() {
      const user = await httpRequest("/auth/me");
      sessionStorage.setItem("ntunhs_current_user", JSON.stringify(user));
      return user;
    },

    async changePassword(currentPassword, newPassword) {
      return httpRequest("/auth/password", {
        method: "PUT",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword
        })
      });
    },

    async getSemesters() {
      return httpRequest("/courses/semesters");
    },

    async getDepartments(semester) {
      const qs = new URLSearchParams({ semester: semester || "115-1" });
      return httpRequest("/courses/departments?" + qs.toString());
    },

    async getCourses(params) {
      params = params || {};
      const qs = new URLSearchParams();
      Object.keys(params).forEach(function (key) {
        const v = params[key];
        if (v !== undefined && v !== null && v !== "") qs.set(key, String(v));
      });
      const data = await httpRequest("/courses?" + qs.toString());
      return {
        total: data.total || 0,
        page: data.page || 1,
        page_size: data.page_size || 10,
        items: (data.items || []).map(normalizeCourse)
      };
    },

    async getCourse(id) {
      const raw = await httpRequest("/courses/" + encodeURIComponent(id));
      return normalizeCourse(raw);
    },

    async compareCourses(ids) {
      const qs = new URLSearchParams({ ids: ids.join(",") });
      const data = await httpRequest("/courses/compare?" + qs.toString());
      return {
        items: (data.items || []).map(normalizeCourse),
        not_found: data.not_found || []
      };
    },

    async getBuildings() {
      return httpRequest("/rooms/buildings");
    },

    async getRoomsByCodes(codes) {
      const text = Array.isArray(codes) ? codes.join("、") : String(codes || "");
      const qs = new URLSearchParams({ codes: text });
      return httpRequest("/rooms?" + qs.toString());
    },

    async getRoom(code) {
      return httpRequest("/rooms/" + encodeURIComponent(code));
    },

    async getWishlist() {
      const data = await httpRequest("/wishlist");
      return {
        items: (data.items || []).map(normalizeCourse),
        conflicts: data.conflicts || [],
        credits: data.credits || { required: 0, elective: 0, total: 0, in_range: false }
      };
    },

    async addToWishlist(courseId) {
      const data = await httpRequest("/wishlist", {
        method: "POST",
        body: JSON.stringify({ course_id: String(courseId) })
      });
      return {
        added: data.added,
        items: (data.items || []).map(normalizeCourse),
        conflicts: data.conflicts || [],
        credits: data.credits || { required: 0, elective: 0, total: 0, in_range: false }
      };
    },

    async removeFromWishlist(courseId) {
      const data = await httpRequest("/wishlist/" + encodeURIComponent(courseId), {
        method: "DELETE"
      });
      return {
        removed: data.removed,
        items: (data.items || []).map(normalizeCourse),
        conflicts: data.conflicts || [],
        credits: data.credits || { required: 0, elective: 0, total: 0, in_range: false }
      };
    },

    async clearWishlist() {
      return httpRequest("/wishlist", { method: "DELETE" });
    },

    async adminGetUsers(params) {
      params = params || {};
      const qs = new URLSearchParams();
      Object.keys(params).forEach(function (key) {
        const v = params[key];
        if (v !== undefined && v !== null && v !== "") qs.set(key, String(v));
      });
      return httpRequest("/admin/users?" + qs.toString());
    },

    async adminCreateUser(username, password, role) {
      return httpRequest("/admin/users", {
        method: "POST",
        body: JSON.stringify({ username: username, password: password, role: role })
      });
    },

    async adminSetUserActive(userId, isActive) {
      return httpRequest("/admin/users/" + encodeURIComponent(userId), {
        method: "PATCH",
        body: JSON.stringify({ is_active: Boolean(isActive) })
      });
    },

    async adminResetPassword(userId, newPassword) {
      return httpRequest("/admin/users/" + encodeURIComponent(userId) + "/reset-password", {
        method: "POST",
        body: JSON.stringify({ new_password: newPassword })
      });
    },

    async adminCreateCourse(payload) {
      const raw = await httpRequest("/admin/courses", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      return normalizeCourse(raw);
    },

    async adminUpdateCourse(courseId, payload) {
      const raw = await httpRequest("/admin/courses/" + encodeURIComponent(courseId), {
        method: "PATCH",
        body: JSON.stringify(payload)
      });
      return normalizeCourse(raw);
    },

    async adminDeleteCourse(courseId) {
      return httpRequest("/admin/courses/" + encodeURIComponent(courseId), {
        method: "DELETE"
      });
    }
  };

  global.CourseAPI = CourseAPI;
})(typeof window !== "undefined" ? window : global);
