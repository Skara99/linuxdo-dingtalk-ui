/* 纯函数与纯常量：无 DOM / 无网络依赖，node --test 可直接单测。
 * 构建时由 build.mjs 去掉 export 前缀并入用户脚本。 */

export const AVATAR_COLORS = [
    "#1677FF", "#13C2C2", "#5B8FF9", "#8B6CFF",
    "#10B981", "#E6A23C", "#61758A", "#E85D5D"
  ];
  export function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  export function debounce(fn, wait) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  export function avatarColor(name) {
    let hash = 0;
    const s = String(name || "?");
    for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  }

  export function avatarLetter(name) {
    const s = String(name || "?").trim();
    const ch = [...s][0] || "?";
    return /[a-z]/i.test(ch) ? ch.toUpperCase() : ch;
  }
  export function formatTime(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const now = Date.now();
    const diff = now - date.getTime();
    const minute = 60e3, hour = 3600e3, day = 86400e3;
    if (diff < minute) return "刚刚";
    if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
    if (diff < day && date.getDate() === new Date().getDate()) {
      return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    }
    if (diff < 2 * day) return "昨天";
    if (diff < 365 * day) return `${date.getMonth() + 1}-${String(date.getDate()).padStart(2, "0")}`;
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  }

  export function formatClock(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
  export function normalizeUsername(name) {
    return String(name ?? "").trim().replace(/^@/, "").toLowerCase();
  }

  export function normalizeUserId(value) {
    const id = String(value ?? "").trim();
    return id ? id.toLowerCase() : "";
  }
  export function booleanFlag(value) {
    return value === true || value === 1 || value === "1" ||
      (typeof value === "string" && value.trim().toLowerCase() === "true");
  }
  export function isTopicPath(pathname) {
    return /^\/t\//.test(pathname);
  }

  /** /t/:slug/:id(/:post) 或 /t/:id(/:post) */
  export function topicRouteFromPath(pathname) {
    const parts = String(pathname || "").split("/").filter(Boolean);
    if (parts[0] !== "t" || parts.length < 2) return { topicId: null, postNumber: 0, slug: "" };
    const postOf = (value) => (/^\d+$/.test(value || "") ? Number(value) : 0);
    if (/^\d+$/.test(parts[1])) {
      return { topicId: Number(parts[1]), postNumber: postOf(parts[2]), slug: "" };
    }
    if (/^\d+$/.test(parts[2] || "")) {
      return { topicId: Number(parts[2]), postNumber: postOf(parts[3]), slug: parts[1] };
    }
    return { topicId: null, postNumber: 0, slug: parts[1] || "" };
  }

  export function topicIdFromPath(pathname) {
    return topicRouteFromPath(pathname).topicId;
  }

  export function postNumberFromPath(pathname) {
    return topicRouteFromPath(pathname).postNumber;
  }
  export function mulberry32(a) {
    a |= 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  export function seededShuffle(arr, seed) {
    const rng = mulberry32(seed);
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
