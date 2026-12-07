// ==UserScript==
// @name         Linux DO · 钉钉 IM 外观
// @namespace    https://linux.do/
// @version      0.6.2
// @description  将 Linux DO 换成钉钉 7.x 桌面端风格；支持浅色/深色/跟随系统，并保留原站交互。
// @author       linuxdo-dingtalk-ui contributors
// @match        https://linux.do/*
// @icon         https://linux.do/favicon.ico
// @noframes
// @grant        none
// @updateURL    https://github.com/Skara99/linuxdo-dingtalk-ui/raw/master/linuxdo-dingtalk.user.js
// @downloadURL  https://github.com/Skara99/linuxdo-dingtalk-ui/raw/master/linuxdo-dingtalk.user.js
// @homepageURL  https://github.com/Skara99/linuxdo-dingtalk-ui
// @license      MIT
// @run-at       document-start
// ==/UserScript==

(function () {
  "use strict";

  // @noframes 双保险：即使脚本管理器忽略该指令，iframe 内也不启动整套 UI。
  if (window.top !== window.self) return;

/* 纯函数与纯常量：无 DOM / 无网络依赖，node --test 可直接单测。
 * 构建时由 build.mjs 去掉 export 前缀并入用户脚本。 */

const AVATAR_COLORS = [
    "#1677FF", "#13C2C2", "#5B8FF9", "#8B6CFF",
    "#10B981", "#E6A23C", "#61758A", "#E85D5D"
  ];
  function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function debounce(fn, wait) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  function avatarColor(name) {
    let hash = 0;
    const s = String(name || "?");
    for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  }

  function avatarLetter(name) {
    const s = String(name || "?").trim();
    const ch = [...s][0] || "?";
    return /[a-z]/i.test(ch) ? ch.toUpperCase() : ch;
  }
  function formatTime(iso) {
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

  function formatClock(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
  function normalizeUsername(name) {
    return String(name ?? "").trim().replace(/^@/, "").toLowerCase();
  }

  function normalizeUserId(value) {
    const id = String(value ?? "").trim();
    return id ? id.toLowerCase() : "";
  }
  function booleanFlag(value) {
    return value === true || value === 1 || value === "1" ||
      (typeof value === "string" && value.trim().toLowerCase() === "true");
  }
  function isTopicPath(pathname) {
    return /^\/t\//.test(pathname);
  }

  /** /t/:slug/:id(/:post) 或 /t/:id(/:post) */
  function topicRouteFromPath(pathname) {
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

  function topicIdFromPath(pathname) {
    return topicRouteFromPath(pathname).topicId;
  }

  function postNumberFromPath(pathname) {
    return topicRouteFromPath(pathname).postNumber;
  }
  function mulberry32(a) {
    a |= 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function seededShuffle(arr, seed) {
    const rng = mulberry32(seed);
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /* ============================== 主题样式（构建时从 src/theme.css 内联） ============================== */

  const THEME_CSS = "/* ---------- Token ---------- */\n.dingtalk-im-theme {\n  color-scheme: light !important;\n  --dt-blue: #1677FF;\n  --dt-blue-hover: #0958D9;\n  --dt-blue-soft: #E6F4FF;\n  --dt-blue-chip: #BAE0FF;\n  --dt-title: #171B23;\n  --dt-accent: #1677FF;\n  --dt-accent-soft: #E6F4FF;\n  --dt-nav2-bg: #FFFFFF;\n  --dt-nav2-border: #E6E8EB;\n  --dt-text: #171B23;\n  --dt-text-2: #484B51;\n  --dt-text-3: #8A8F99;\n  --dt-text-4: #B0B4BE;\n  --dt-bg: #FFFFFF;\n  --dt-chat-bg: #F5F6F7;\n  --dt-hover: #F2F3F5;\n  --dt-active: #E6F4FF;\n  --dt-bubble-other: #FFFFFF;\n  --dt-bubble-me: #DCEEFF;\n  --dt-border: #E6E8EB;\n  --dt-border-strong: #D5D8DE;\n  --dt-danger: #FF4D4F;\n  --dt-rail-bg: #F5F6F7;\n  --dt-strip-bg: transparent;\n  --dt-nav: 54px;\n  --dt-nav2w: 0px;\n  --dt-strip: 0px;\n  --dt-list: 256px;\n  --dt-header-h: 0px;\n  --dt-font: \"PingFang SC\", \"Microsoft YaHei\", \"Helvetica Neue\", Inter, -apple-system, BlinkMacSystemFont, sans-serif;\n  --radius: 8px;\n\n  --primary: var(--dt-text);\n  --primary-medium: var(--dt-text-2);\n  --primary-low: var(--dt-text-3);\n  --secondary: var(--dt-bg);\n  --tertiary: var(--dt-accent);\n  --header_background: #FFFFFF;\n  --header_primary: var(--dt-text);\n  --d-hover: var(--dt-hover);\n}\n\n/* 整站颜色模式：由运行时同步 html/body 与站点 stylesheet */\nhtml.dingtalk-im-theme,\nhtml.dingtalk-im-theme body {\n  color-scheme: light !important;\n}\n\n/* ---------- 字体与基础 ---------- */\n.dingtalk-im-theme body { font-family: var(--dt-font) !important; }\n\n/* 站点无全局 border-box：自绘面板统一盒模型，否则 padding 会加宽导致互相堆叠 */\n.dingtalk-rail, .dingtalk-rail *,\n.dingtalk-list-panel, .dingtalk-list-panel *,\n.dingtalk-chat-panel, .dingtalk-chat-panel *,\n.dingtalk-mode-fab { box-sizing: border-box; }\n\n/* ---------- 顶栏视觉隐藏（保留 DOM，供 user-menu 挂载/点击） ---------- */\n.dingtalk-im-theme .d-header-wrap,\n.dingtalk-im-theme .d-header {\n  position: fixed !important;\n  left: 0 !important; top: 0 !important;\n  width: 0 !important; height: 0 !important;\n  max-width: 0 !important; max-height: 0 !important;\n  overflow: hidden !important;\n  opacity: 0 !important;\n  pointer-events: none !important;\n  margin: 0 !important; padding: 0 !important;\n  border: none !important;\n  clip: rect(0, 0, 0, 0) !important;\n  z-index: -1 !important;\n}\n/* 允许脚本对用户按钮做 programmatic click */\n.dingtalk-im-theme #current-user,\n.dingtalk-im-theme #toggle-current-user,\n.dingtalk-im-theme .header-dropdown-toggle.current-user {\n  pointer-events: auto !important;\n}\n.dingtalk-im-theme #main-outlet-wrapper {\n  padding-top: var(--dt-header-h) !important;\n  margin-left: calc(var(--dt-nav) + var(--dt-nav2w) + var(--dt-strip)) !important;\n}\n\n/* ---------- 展开栏：原生侧栏原样搬入（内容与文案不变，≡ 滑出） ---------- */\n.dingtalk-im-theme.dingtalk-nav2-open { --dt-nav2w: 240px; }\nhtml.dingtalk-im-theme body .sidebar-wrapper {\n  display: block !important;\n  position: fixed;\n  left: var(--dt-nav); top: 0; bottom: 0;\n  width: 240px !important;\n  background-color: #FFFFFF !important;\n  background-image: none !important;\n  backdrop-filter: none !important;\n  box-shadow: none !important;\n  border-right: 1px solid var(--dt-border);\n  z-index: 600;\n  transform: translateX(-105%);\n  visibility: hidden;\n  transition: transform 0.18s ease, visibility 0.18s;\n  /* 站点可能是深色方案：强制钉钉浅色调色板 */\n  --primary: var(--dt-text);\n  --primary-medium: var(--dt-text-2);\n  --primary-low: var(--dt-text-3);\n  --primary-low-mid: #BBBFC4;\n  --primary-very-low: #F0F2F5;\n  --primary-50: #F5F6F7;\n  --primary-100: #EBEDEF;\n  --primary-200: #E8E9EB;\n  --primary-300: #DEE0E3;\n  --secondary: #FFFFFF;\n  --tertiary: var(--dt-accent);\n  --quaternary: var(--dt-accent);\n  --d-hover: var(--dt-hover);\n  --d-sidebar-background: #FFFFFF;\n  --d-sidebar-border-color: var(--dt-border);\n  color: var(--dt-text);\n}\n/* 可能盖住白底的子层/伪层一律透明 */\nhtml.dingtalk-im-theme body .sidebar-wrapper *,\nhtml.dingtalk-im-theme body .sidebar-wrapper *::before,\nhtml.dingtalk-im-theme body .sidebar-wrapper *::after {\n  background-color: transparent !important;\n  background-image: none !important;\n  backdrop-filter: none !important;\n}\n.dingtalk-im-theme.dingtalk-nav2-open .sidebar-wrapper {\n  transform: none;\n  visibility: visible;\n}\n/*\n * 锁定态把 #main-outlet-wrapper 设成 pointer-events:none，\n * 而 Discourse 的 .sidebar-wrapper 在其内部 → 展开后只能看不能点。\n * 侧栏自身及子元素显式恢复点击。\n */\n.dingtalk-im-theme .sidebar-wrapper,\n.dingtalk-im-theme .sidebar-wrapper * {\n  pointer-events: auto !important;\n}\nhtml.dingtalk-im-theme body .sidebar-wrapper .sidebar-container {\n  height: 100%;\n  border-right: none;\n}\n/* 侧栏内部元素统一到钉钉浅色观感 */\n.dingtalk-im-theme .sidebar-wrapper .sidebar-section-header,\n.dingtalk-im-theme .sidebar-wrapper .sidebar-section-header-text {\n  color: var(--dt-text-3) !important;\n}\n.dingtalk-im-theme .sidebar-wrapper .sidebar-section-link {\n  color: var(--dt-text-2) !important;\n  border-radius: 8px;\n  transition: background-color 0.15s;\n}\nhtml.dingtalk-im-theme body .sidebar-wrapper .sidebar-section-link:hover {\n  background-color: var(--dt-hover) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme body .sidebar-wrapper .sidebar-section-link.active {\n  background-color: var(--dt-active) !important;\n  color: var(--dt-accent) !important;\n}\n.dingtalk-im-theme .sidebar-wrapper .sidebar-section-content svg,\n.dingtalk-im-theme .sidebar-wrapper .sidebar-section-link-prefix {\n  color: var(--dt-text-3);\n}\n/* 底部黑色聊天抽屉与侧栏底栏（用户栏）会破坏三栏观感，隐藏（不限于 sidebar 内部） */\n.dingtalk-im-theme .chat-drawer-container,\n.dingtalk-im-theme #chat-drawer,\n.dingtalk-im-theme .chat-drawer,\n.dingtalk-im-theme [class*=\"sidebar-footer\"],\n.dingtalk-im-theme [id*=\"chat-drawer\"] {\n  display: none !important;\n}\n\n/*\n * 原生用户菜单必须留在 .user-menu-dropdown-wrapper 内：\n * Discourse 用该父层判断“点击菜单内/外”，拆出子节点会让所有菜单项在\n * pointerdown 阶段被误判为外部点击。打开时仅解除顶栏祖先的裁剪。\n */\n.dingtalk-im-theme.dingtalk-notif-open .d-header-wrap,\n.dingtalk-im-theme.dingtalk-notif-open .d-header {\n  overflow: visible !important;\n  opacity: 1 !important;\n  visibility: visible !important;\n  pointer-events: none !important;\n  clip: auto !important;\n  z-index: 450 !important;\n}\n.dingtalk-im-theme.dingtalk-notif-open .user-menu-dropdown-wrapper {\n  overflow: visible !important;\n  pointer-events: none !important;\n  visibility: visible !important;\n}\n.dingtalk-im-theme.dingtalk-notif-open .d-header .contents > :not(.panel),\n.dingtalk-im-theme.dingtalk-notif-open .d-header .panel > :not(.user-menu-dropdown-wrapper) {\n  visibility: hidden !important;\n  pointer-events: none !important;\n}\n/* 左侧栏头像通知：仅在 html.dingtalk-notif-open 时显示，避免关不掉 */\n.dingtalk-im-theme .user-menu.dingtalk-user-menu-float,\n.dingtalk-im-theme .user-menu.revamped.menu-panel.dingtalk-user-menu-float,\n.dingtalk-im-theme .user-menu.menu-panel.dingtalk-user-menu-float {\n  display: none !important;\n  opacity: 0 !important;\n  visibility: hidden !important;\n  pointer-events: none !important;\n}\n.dingtalk-im-theme.dingtalk-notif-open .user-menu.dingtalk-user-menu-float,\n.dingtalk-im-theme.dingtalk-notif-open .user-menu.revamped.menu-panel.dingtalk-user-menu-float,\n.dingtalk-im-theme.dingtalk-notif-open .user-menu.menu-panel.dingtalk-user-menu-float {\n  display: block !important;\n  position: fixed !important;\n  left: 8px !important;\n  top: calc(var(--dt-header-h) + 4px) !important;\n  right: auto !important;\n  bottom: auto !important;\n  width: 320px !important;\n  max-width: min(320px, calc(100vw - 20px)) !important;\n  max-height: calc(100vh - 28px) !important;\n  margin: 0 !important;\n  z-index: 450 !important;\n  box-shadow: 0 8px 28px rgba(31, 35, 41, 0.18) !important;\n  border-radius: 8px !important;\n  overflow: auto !important;\n  pointer-events: auto !important;\n  opacity: 1 !important;\n  visibility: visible !important;\n  background: #fff !important;\n  color: var(--dt-text) !important;\n  clip: auto !important;\n}\n\n/* ---------- 最左：钉钉文字导航栏（浅色渐变；仅「更多」可点，展开原生侧栏） ---------- */\n\n.dingtalk-rail {\n  position: fixed; left: 0; top: var(--dt-header-h); bottom: 0;\n  width: var(--dt-nav);\n  background: linear-gradient(180deg, #D5E0F8 0%, #DCE4F9 100%);\n  display: flex; flex-direction: column; align-items: center;\n  padding: 6px 0 8px;\n  z-index: 350;\n  font-family: var(--dt-font);\n  /* 不能 overflow:hidden：顶部组织 chip 的名称要溢出到中栏头部区 */\n  overflow: visible;\n}\n.dingtalk-rail-head {\n  width: 100%; flex-shrink: 0;\n  padding: 2px 8px 8px;\n  position: relative; z-index: 360;\n}\n.dingtalk-rail-org-chip {\n  display: flex; align-items: center; gap: 6px;\n  white-space: nowrap; cursor: pointer;\n  border-radius: 8px; padding: 2px 4px; margin-left: -4px;\n}\n.dingtalk-rail-org-chip:hover { background: rgba(255,255,255,.6); }\n.dingtalk-rail-org-chip:hover .dingtalk-rail-org-name { color: var(--dt-blue); }\n.dingtalk-rail-org-logo img { width: 100%; height: 100%; object-fit: cover; border-radius: 6px; }\n.dingtalk-rail-org-logo {\n  width: 24px; height: 24px; border-radius: 6px; flex-shrink: 0;\n  background: #4096FF; color: #fff;\n  display: grid; place-items: center; font-size: 12px; font-weight: 700;\n}\n.dingtalk-rail-org-name { font-size: 13px; font-weight: 600; color: var(--dt-text); }\n.dingtalk-rail-org-chip > svg { width: 10px; height: 10px; color: var(--dt-text-3); flex-shrink: 0; }\n/* 头像基础样式（现挂在 titlebar 左侧，类名保留以复用通知逻辑） */\n.dingtalk-rail-avatar {\n  width: 36px; height: 36px; border-radius: 8px;\n  overflow: hidden;\n  display: flex; align-items: center; justify-content: center;\n  color: #fff; font-size: 13px; font-weight: 700;\n  background: #F3A23A;\n  cursor: pointer;\n}\n.dingtalk-rail-avatar img { width: 100%; height: 100%; object-fit: cover; pointer-events: none; }\n.dingtalk-rail-avatar.is-notif-pinned {\n  box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--dt-accent);\n}\n.dingtalk-rail-avatar-badge {\n  position: absolute; top: -4px; right: -6px;\n  min-width: 16px; height: 16px; padding: 0 4px;\n  background: var(--dt-danger); color: #fff;\n  font-size: 10px; font-weight: 700; line-height: 16px; text-align: center;\n  border-radius: 8px;\n  box-shadow: 0 0 0 2px #fff;\n}\n.dingtalk-rail-search { display: none !important; }\n.dingtalk-rail-items {\n  flex: 1; width: 100%; overflow: auto;\n  display: flex; flex-direction: column; align-items: center;\n  padding: 0 8px;\n}\n.dingtalk-rail-items::-webkit-scrollbar { width: 0; }\n.dingtalk-rail-item {\n  width: 100%; border: 0; background: transparent; border-radius: 10px;\n  display: flex; flex-direction: row; align-items: center; justify-content: flex-start;\n  gap: 8px;\n  padding: 9px 10px; color: var(--dt-text-2); cursor: pointer; position: relative;\n  font-size: 16px; line-height: 1; text-align: left;\n}\n.dingtalk-rail-item svg { width: 20px; height: 20px; color: #5B616C; flex-shrink: 0; }\n.dingtalk-rail-item span { white-space: nowrap; }\n.dingtalk-rail-item:hover { background: rgba(255,255,255,.65); }\n.dingtalk-rail-item.active { color: var(--dt-blue); background: #FFFFFF; box-shadow: 0 1px 4px rgba(31,35,41,.06); }\n.dingtalk-rail-item.active svg { color: var(--dt-blue); }\n.dingtalk-rail-bottom { width: 100%; flex-shrink: 0; padding: 4px 8px 0; }\n.dingtalk-theme-controls { position: relative; display: flex; flex-direction: column; gap: 1px; }\n.dingtalk-theme-toggle,\n.dingtalk-theme-options { position: relative; }\n.dingtalk-theme-toggle .dingtalk-theme-icon,\n.dingtalk-theme-options .dingtalk-theme-icon { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; }\n.dingtalk-theme-options { opacity: .82; }\n.dingtalk-theme-options:hover { opacity: 1; }\n.dingtalk-theme-menu[hidden] { display: none !important; }\n.dingtalk-theme-menu {\n  position: fixed;\n  left: calc(var(--dt-nav) + 10px);\n  bottom: 12px;\n  z-index: 1200;\n  width: 190px;\n  padding: 7px;\n  border: 1px solid var(--dt-border);\n  border-radius: 10px;\n  background: var(--dt-bg);\n  box-shadow: 0 12px 30px rgba(31, 35, 41, .18);\n  font-family: var(--dt-font);\n}\n.dingtalk-theme-menu-title { padding: 5px 8px 7px; color: var(--dt-text-3); font-size: 11px; }\n.dingtalk-theme-menu button {\n  width: 100%; height: 34px; display: flex; align-items: center; gap: 8px;\n  padding: 0 8px; border: 0; border-radius: 7px; background: transparent;\n  color: var(--dt-text-2); font: 13px var(--dt-font); text-align: left; cursor: pointer;\n}\n.dingtalk-theme-menu button:hover { background: var(--dt-hover); color: var(--dt-text); }\n.dingtalk-theme-menu button.is-active { background: var(--dt-accent-soft); color: var(--dt-accent); font-weight: 600; }\n.dingtalk-theme-menu button svg { width: 16px; height: 16px; flex: 0 0 auto; }\n.dingtalk-rail-more.is-on { color: var(--dt-blue); background: #FFFFFF; box-shadow: 0 1px 4px rgba(31,35,41,.06); }\n.dingtalk-rail-more.is-on svg { color: var(--dt-blue); }\n/* 右边缘拖拽柄：左右拉伸 rail */\n.dingtalk-rail-resizer {\n  position: fixed; top: var(--dt-header-h); bottom: 0;\n  left: calc(var(--dt-nav) - 3px); width: 6px;\n  cursor: col-resize; z-index: 400;\n  touch-action: none;\n}\n.dingtalk-rail-resizer:hover,\n.dingtalk-rail-resizer.dragging { background: rgba(26,135,255,.3); }\n/* 窄宽度 → 纯图标模式 */\n.dingtalk-rail-compact .dingtalk-rail-item { justify-content: center; padding: 8px 0; }\n.dingtalk-rail-compact .dingtalk-rail-item span { display: none; }\n.dingtalk-rail-compact .dingtalk-rail-head { padding: 2px 0 8px; display: flex; justify-content: center; }\n.dingtalk-rail-compact .dingtalk-rail-org-name,\n.dingtalk-rail-compact .dingtalk-rail-org-chip > svg { display: none; }\n.dingtalk-rail-compact .dingtalk-rail-badge { left: auto; right: 8px; }\n.dingtalk-rail-badge {\n  position: absolute; top: 3px; left: 26px; right: auto;\n  min-width: 16px; height: 16px; padding: 0 4px;\n  background: var(--dt-danger); color: #fff; border-radius: 8px;\n  font-size: 10px; font-weight: 700; line-height: 16px; text-align: center;\n}\n\n.dingtalk-nav2-cat-dot {\n  width: 10px; height: 10px; border-radius: 3px;\n  flex-shrink: 0; margin: 0 4px;\n}\n\n/* ---------- 聊天 header 头像与标题行 ---------- */\n.dingtalk-chat-head-main { display: flex; align-items: center; gap: 10px; min-width: 0; }\n.dingtalk-chat-avatar {\n  width: 28px; height: 28px; border-radius: 6px;\n  flex-shrink: 0; overflow: hidden;\n  display: flex; align-items: center; justify-content: center;\n  color: #fff; font-size: 13px; font-weight: 600;\n}\n/* ---------- 聊天头：标题行（人数 + 分类 chip） ---------- */\n.dingtalk-chat-title-row { display: flex; align-items: center; gap: 8px; min-width: 0; }\n.dingtalk-chat-count {\n  display: inline-flex; align-items: center; gap: 2px;\n  font-size: 12px; color: var(--dt-text-3); font-weight: 400; flex-shrink: 0;\n}\n.dingtalk-chat-count svg { width: 13px; height: 13px; }\n.dingtalk-chat-chips { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }\n.dingtalk-chat-chip {\n  display: inline-flex; align-items: center; gap: 3px;\n  height: 18px; padding: 0 5px; border-radius: 4px;\n  font-size: 11px; line-height: 1; white-space: nowrap;\n  color: var(--dt-blue) !important; background: var(--dt-blue-soft);\n  border: 1px solid #C9E2FF !important;\n  text-decoration: none !important; cursor: pointer;\n}\n.dingtalk-chat-chip .dingtalk-nav2-cat-dot { width: 8px; height: 8px; border-radius: 2px; margin: 0; }\n\n/* ---------- 隐藏原生主内容（三栏路由） ---------- */\n.dingtalk-im-theme.dingtalk-locked body { overflow: hidden !important; }\n.dingtalk-im-theme.dingtalk-locked #main-outlet > * {\n  visibility: hidden !important;\n  height: 0 !important;\n  overflow: hidden !important;\n  margin: 0 !important;\n  padding: 0 !important;\n  border: 0 !important;\n}\n\n/* ---------- 中栏右边缘拖拽柄 ---------- */\n.dingtalk-list-resizer {\n  position: fixed; top: var(--dt-header-h); bottom: 0;\n  left: calc(var(--dt-nav) + var(--dt-nav2w) + var(--dt-list) - 3px); width: 6px;\n  cursor: col-resize; z-index: 400; touch-action: none;\n}\n.dingtalk-list-resizer:hover,\n.dingtalk-list-resizer.dragging { background: rgba(26,135,255,.25); }\n.dingtalk-im-theme.dingtalk-locked.dingtalk-nav2-open .dingtalk-list-resizer { left: calc(var(--dt-nav) + var(--dt-nav2w) + var(--dt-list) - 3px); }\n\n/* ---------- 中栏：会话列表 ---------- */\n.dingtalk-list-panel {\n  position: fixed;\n  top: var(--dt-header-h);\n  left: calc(var(--dt-nav) + var(--dt-nav2w) + var(--dt-strip));\n  width: var(--dt-list);\n  bottom: 0;\n  background: #F5F7FB;\n  border-right: 1px solid var(--dt-border);\n  display: flex;\n  flex-direction: column;\n  z-index: 200;\n  font-family: var(--dt-font);\n}\n.dingtalk-list-header {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  height: 44px;\n  padding: 0 10px;\n  flex-shrink: 0;\n  border-bottom: 1px solid transparent;\n}\n.dingtalk-list-title { display: none !important; }\n/* 消息/未读：分段控件胶囊 */\n.dingtalk-list-chips {\n  display: inline-flex; align-items: center; gap: 2px;\n  background: #E7EAF1; border-radius: 14px; padding: 2px;\n  flex-shrink: 0;\n}\n.dingtalk-chip {\n  height: 24px; padding: 0 12px; border: 0; border-radius: 12px;\n  background: transparent; color: var(--dt-text-2); font-size: 13px; cursor: pointer;\n  font-family: var(--dt-font);\n  display: inline-flex; align-items: center; gap: 3px;\n  white-space: nowrap; flex-shrink: 0;\n}\n.dingtalk-chip .n { font-weight: 600; }\n.dingtalk-chip.active { background: #FFFFFF; color: var(--dt-text); font-weight: 600; box-shadow: 0 1px 3px rgba(31,35,41,.12); }\n.dingtalk-list-actions { display: flex; gap: 6px; margin-left: auto; align-items: center; }\n.dingtalk-chip-icon {\n  width: 26px; height: 26px; border-radius: 50%; background: #E7EAF1;\n  border: 0; display: grid; place-items: center; color: var(--dt-text-2); cursor: pointer; padding: 0;\n}\n.dingtalk-chip-icon:hover { background: #DCE1EA; }\n.dingtalk-chip-icon.is-on, .dingtalk-list-nav-toggle[aria-expanded=\"true\"] { color: var(--dt-accent); background: var(--dt-accent-soft); }\n.dingtalk-chip-icon svg { width: 14px; height: 14px; }\n.dingtalk-list-nav-toggle[aria-expanded=\"true\"] { color: var(--dt-accent); background: var(--dt-accent-soft); }\n.dingtalk-list-nav {\n  display: none !important;\n  flex-wrap: wrap;\n  gap: 6px;\n  padding: 10px 12px 10px;\n  flex-shrink: 0;\n  border-bottom: 1px solid var(--dt-border);\n}\n.dingtalk-list-nav.open,\n.dingtalk-list-panel.dingtalk-list-nav-open .dingtalk-list-nav {\n  display: flex !important;\n}\n.dingtalk-list-nav a {\n  display: inline-flex; align-items: center;\n  height: 28px; padding: 0 10px;\n  border-radius: 14px;\n  font-size: 12px; line-height: 1;\n  color: var(--dt-text-2) !important;\n  text-decoration: none !important;\n  border: 1px solid var(--dt-border) !important;\n  background: var(--dt-bg);\n  transition: background 0.15s, color 0.15s, border-color 0.15s;\n}\n.dingtalk-list-nav a:hover {\n  background: var(--dt-hover);\n  color: var(--dt-text) !important;\n}\n.dingtalk-list-nav a.active {\n  background: var(--dt-accent-soft);\n  color: var(--dt-accent) !important;\n  border-color: #C2D4FF !important;\n  font-weight: 500;\n}\n.dingtalk-icon-btn {\n  width: 32px; height: 32px;\n  border: none; border-radius: 8px;\n  background: transparent; color: var(--dt-text-2);\n  cursor: pointer; display: inline-flex;\n  align-items: center; justify-content: center;\n  transition: background 0.15s;\n  padding: 0;\n}\n.dingtalk-icon-btn:hover { background: var(--dt-hover); }\n.dingtalk-icon-btn svg { width: 18px; height: 18px; }\n.dingtalk-list-body { flex: 1; overflow-y: auto; overscroll-behavior: contain; }\n.dingtalk-list-body::-webkit-scrollbar { width: 6px; }\n.dingtalk-list-body::-webkit-scrollbar-thumb { background: var(--dt-border-strong); border-radius: 3px; }\n\n.dingtalk-conv {\n  display: flex; gap: 8px;\n  padding: 7px 10px;\n  position: relative;\n  text-decoration: none !important;\n  cursor: pointer;\n  transition: background 0.15s;\n  border: none !important;\n}\n.dingtalk-conv:hover { background: var(--session-hover, var(--dt-hover)); }\n.dingtalk-conv.active { background: var(--session-active, var(--dt-active)); }\n.dingtalk-conv-avatar {\n  width: 44px; height: 44px; border-radius: 8px;\n  flex-shrink: 0; overflow: hidden;\n  display: flex; align-items: center; justify-content: center;\n  color: #fff; font-size: 15px; font-weight: 600;\n}\n/* 头像模板返回的图片通常是 96px；必须约束到头像框，否则会按原始尺寸溢出并被裁成放大的局部。 */\n.dingtalk-conv-avatar img,\n.dingtalk-chat-avatar img {\n  display: block;\n  width: 100%;\n  height: 100%;\n  max-width: 100%;\n  max-height: 100%;\n  object-fit: cover;\n}\n/* 伪装文字头像：保持圆形；实心 / 空心；字数 3～5 */\n.dingtalk-conv-avatar.is-text-avatar {\n  box-sizing: border-box;\n  padding: 3px;\n  letter-spacing: 0;\n  text-align: center;\n}\n.dingtalk-conv-avatar .dingtalk-avatar-text {\n  line-height: 1; font-weight: 700;\n  font-size: 13px;\n}\n.dingtalk-conv-avatar .dingtalk-avatar-text[data-len=\"1\"] { font-size: 14px; }\n.dingtalk-conv-avatar.is-grid-mask {\n  display: grid;\n  grid-template-columns: repeat(3, 1fr);\n  grid-template-rows: repeat(3, 1fr);\n  gap: 0;\n  background: #C9E7FF;\n  padding: 0;\n  overflow: hidden;\n}\n.dingtalk-conv-avatar.is-grid-mask > span {\n  display: flex; align-items: center; justify-content: center;\n  width: 100%; height: 100%;\n  color: #fff; font-size: 7px; font-weight: 700; line-height: 1;\n}\n.dingtalk-mask-avatar-toggle.is-on {\n  color: var(--dt-accent); background: var(--dt-accent-soft);\n}\n.dingtalk-conv-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }\n.dingtalk-conv-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }\n.dingtalk-conv-avatar.is-group {\n  display: grid;\n  grid-template-columns: repeat(3, 1fr);\n  grid-template-rows: repeat(3, 1fr);\n  gap: 0;\n  background: #C9E7FF;\n  padding: 0;\n  overflow: hidden;\n}\n.dingtalk-conv-avatar.is-group img,\n.dingtalk-conv-avatar.is-group span {\n  width: 100%; height: 100%; object-fit: cover; background: #D4E5FF;\n}\n.dingtalk-conv-title {\n  display: flex; align-items: center; gap: 6px;\n  min-width: 0; flex: 1;\n}\n.dingtalk-conv-name {\n  font-size: 14px; font-weight: 500; color: var(--dt-text);\n  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;\n  flex: 1; min-width: 0;\n}\n.dingtalk-conv-tag {\n  display: inline-flex; align-items: center;\n  height: 16px; padding: 0 5px; border-radius: 4px;\n  font-size: 10px; line-height: 1; white-space: nowrap; flex-shrink: 0;\n  color: #4096FF; background: #E8F3FF;\n  border: 1px solid #A8CFFF;\n}\n.dingtalk-conv-time { font-size: 12px; color: var(--dt-text-3); flex-shrink: 0; }\n.dingtalk-conv-bottom { display: flex; align-items: center; justify-content: space-between; gap: 8px; }\n.dingtalk-conv-msg {\n  font-size: 13px; color: var(--dt-text-3);\n  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;\n}\n.dingtalk-conv-badge {\n  position: absolute; right: 12px; bottom: 12px;\n  min-width: 16px; height: 16px; padding: 0 4px;\n  background: var(--dt-danger); color: #fff;\n  font-size: 10px; font-weight: 700; line-height: 16px; text-align: center;\n  border-radius: 8px; flex-shrink: 0;\n}\n.dingtalk-list-status {\n  padding: 14px; text-align: center;\n  font-size: 12px; color: var(--dt-text-3);\n}\n\n/* ---------- 右栏：聊天详情 ---------- */\n.dingtalk-chat-panel {\n  position: fixed;\n  top: var(--dt-header-h);\n  left: calc(var(--dt-nav) + var(--dt-nav2w) + var(--dt-strip) + var(--dt-list));\n  right: 0; bottom: 0;\n  background: var(--dt-chat-bg);\n  display: flex; flex-direction: column;\n  z-index: 420;\n  font-family: var(--dt-font);\n}\n.dingtalk-chat-header {\n  height: 52px; flex-shrink: 0;\n  background: #F5F7FB;\n  border-bottom: 1px solid var(--dt-border);\n  display: flex; align-items: center;\n  justify-content: space-between;\n  padding: 0 20px; gap: 12px;\n}\n.dingtalk-chat-titles { min-width: 0; }\n.dingtalk-chat-title {\n  font-size: 16px; font-weight: 600; color: var(--dt-text);\n  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;\n}\n.dingtalk-chat-sub { font-size: 12px; color: var(--dt-text-3); margin-top: 1px; }\n.dingtalk-chat-actions { display: flex; gap: 4px; flex-shrink: 0; }\n.dingtalk-chat-body {\n  flex: 1; overflow-y: auto;\n  padding: 20px 24px;\n  display: flex; flex-direction: column; gap: 16px;\n  overscroll-behavior: contain;\n}\n.dingtalk-chat-body::-webkit-scrollbar { width: 6px; }\n.dingtalk-chat-body::-webkit-scrollbar-thumb { background: var(--dt-border-strong); border-radius: 3px; }\n\n.dingtalk-msg { display: flex; gap: 10px; max-width: 78%; }\n.dingtalk-msg-other { align-self: flex-start; }\n.dingtalk-msg-me { align-self: flex-end; flex-direction: row-reverse; }\n.dingtalk-msg-avatar {\n  width: 36px; height: 36px; border-radius: 8px;\n  flex-shrink: 0; overflow: hidden;\n  display: flex; align-items: center; justify-content: center;\n  color: #fff; font-size: 14px; font-weight: 600;\n}\n.dingtalk-msg-avatar img { width: 100%; height: 100%; object-fit: cover; }\n.dingtalk-chat-panel [data-user-card],\n.dingtalk-member-panel [data-user-card] { cursor: pointer; }\n.dingtalk-chat-panel [data-user-card]:focus-visible,\n.dingtalk-member-panel [data-user-card]:focus-visible {\n  outline: 2px solid var(--dt-accent);\n  outline-offset: 2px;\n}\n.dingtalk-topic-bookmark.is-bookmarked {\n  color: var(--dt-accent);\n  background: var(--dt-accent-soft);\n}\n.dingtalk-topic-bookmark.is-bookmarked svg path { fill: currentColor; }\n.dingtalk-chat-panel[data-empty=\"1\"] .dingtalk-topic-bookmark { display: none; }\n.dingtalk-msg-content { min-width: 0; display: flex; flex-direction: column; position: relative; }\n.dingtalk-msg-me .dingtalk-msg-content { align-items: flex-end; }\n.dingtalk-msg-name { font-size: 12px; color: var(--dt-text-3); margin-bottom: 4px; }\n.dingtalk-msg-me .dingtalk-msg-name { display: none; }\n.dingtalk-reply-reference {\n  display: grid; grid-template-columns: 16px minmax(0, 1fr); column-gap: 6px;\n  max-width: 420px; margin: 0 0 5px; padding: 5px 8px;\n  color: var(--dt-text-2) !important; background: rgba(22, 119, 255, .09);\n  border-left: 2px solid var(--dt-accent); border-radius: 3px;\n  text-align: left; text-decoration: none !important; cursor: pointer;\n}\n.dingtalk-reply-reference:hover { background: rgba(22, 119, 255, .15); }\n.dingtalk-reply-reference:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: 2px; }\n.dingtalk-reply-reference svg {\n  grid-row: 1 / span 2; width: 15px; height: 15px; margin-top: 1px; color: var(--dt-accent);\n}\n.dingtalk-reply-reference-label {\n  min-width: 0; overflow: hidden; color: var(--dt-accent);\n  font-size: 11px; font-weight: 600; line-height: 16px; text-overflow: ellipsis; white-space: nowrap;\n}\n.dingtalk-reply-reference-preview {\n  min-width: 0; overflow: hidden; color: var(--dt-text-3);\n  font-size: 11px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap;\n}\n.dingtalk-msg.is-reply-target .dingtalk-msg-bubble {\n  outline: 2px solid var(--dt-accent); outline-offset: 3px;\n}\n.dingtalk-msg-bubble {\n  padding: 10px 14px;\n  font-size: 14px; line-height: 1.6;\n  color: var(--dt-text);\n  word-break: break-word;\n  overflow-wrap: anywhere;\n}\n.dingtalk-msg-other .dingtalk-msg-bubble {\n  background: var(--dt-bubble-other);\n  border-radius: 8px;\n  box-shadow: 0 1px 0 rgba(0,0,0,.03);\n}\n.dingtalk-msg-me .dingtalk-msg-bubble {\n  background: var(--dt-bubble-me);\n  border-radius: 8px;\n}\n.dingtalk-msg-bubble p { margin: 0 0 8px; }\n.dingtalk-msg-bubble p:last-child { margin-bottom: 0; }\n.dingtalk-msg-bubble img { max-width: 100%; border-radius: 6px; }\n.dingtalk-msg-bubble img:not(.emoji):not(.site-icon) { cursor: zoom-in; }\n.dingtalk-msg-bubble pre {\n  background: rgba(127,127,127,0.12);\n  padding: 8px 10px; border-radius: 6px;\n  overflow-x: auto; font-size: 13px;\n}\n.dingtalk-msg-bubble code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }\n.dingtalk-msg-bubble blockquote {\n  margin: 0 0 8px; padding: 4px 10px;\n  border-left: 3px solid var(--dt-accent);\n  background: rgba(51,112,255,0.06);\n  border-radius: 0 6px 6px 0;\n}\n.dingtalk-msg-bubble a { color: var(--dt-accent); }\n.dingtalk-msg-meta {\n  font-size: 11px; color: var(--dt-text-3);\n  margin-top: 4px; display: flex; gap: 8px; align-items: center;\n}\n.dingtalk-msg-time-sep {\n  align-self: center;\n  font-size: 12px; color: var(--dt-text-3);\n  padding: 2px 10px;\n}\n.dingtalk-msg-tools {\n  position: absolute; top: -14px; right: 0; z-index: 5;\n  display: flex; align-items: center; gap: 2px;\n  background: var(--dt-bg);\n  border: 1px solid var(--dt-border);\n  border-radius: 8px;\n  padding: 2px;\n  box-shadow: 0 2px 8px rgba(31, 35, 41, 0.1);\n  opacity: 0; visibility: hidden;\n  transition: opacity 0.15s ease;\n}\n.dingtalk-msg:hover .dingtalk-msg-tools { opacity: 1; visibility: visible; }\n.dingtalk-msg-me .dingtalk-msg-tools { right: auto; left: 0; }\n.dingtalk-msg-tool {\n  width: 26px; height: 26px;\n  display: flex; align-items: center; justify-content: center;\n  border: none; background: transparent; cursor: pointer;\n  border-radius: 6px; color: var(--dt-text-2);\n  padding: 0;\n}\n.dingtalk-msg-tool svg { width: 15px; height: 15px; }\n.dingtalk-msg-tool:hover { background: var(--dt-hover); color: var(--dt-accent); }\n.dingtalk-msg-tool.liked,\n.dingtalk-msg-tool.bookmarked { color: var(--dt-accent); }\n.dingtalk-msg-tool.bookmarked svg path { fill: currentColor; }\n\n.dingtalk-chat-empty, .dingtalk-chat-error, .dingtalk-chat-loading {\n  margin: auto;\n  display: flex; flex-direction: column;\n  align-items: center; gap: 10px;\n  color: var(--dt-text-3); font-size: 14px;\n  text-align: center; padding: 40px 20px;\n}\n.dingtalk-chat-empty svg, .dingtalk-chat-error svg {\n  width: 56px; height: 56px; opacity: 0.5;\n}\n.dingtalk-empty-btn {\n  margin-top: 6px;\n  border: 1px solid var(--dt-border-strong);\n  background: var(--dt-bg); color: var(--dt-text-2);\n  border-radius: 6px; height: 32px; padding: 0 14px;\n  font-size: 13px; cursor: pointer; font-family: var(--dt-font);\n}\n.dingtalk-empty-btn:hover { background: var(--dt-hover); }\n\n/* ---------- 钉钉 composer：白卡片，输入区 + 下方工具行 + 发送钮 ---------- */\n.dingtalk-composer {\n  background: transparent; border-top: none;\n  padding: 4px 12px 12px; flex-shrink: 0;\n}\n.dingtalk-composer-card {\n  background: #FFFFFF;\n  border: 1px solid var(--dt-border);\n  border-radius: 12px;\n  cursor: pointer;\n  transition: border-color 0.15s, box-shadow 0.15s;\n}\n.dingtalk-composer-card:hover {\n  border-color: #C2D4FF;\n  box-shadow: 0 2px 10px rgba(26,135,255,.08);\n}\n.dingtalk-composer-tools {\n  display: flex; align-items: center; gap: 0; padding: 0 8px 6px;\n}\n.dingtalk-composer-tools .dingtalk-icon-btn { width: 28px; height: 28px; }\n.dingtalk-composer-tools .spacer { flex: 1; }\n.dingtalk-composer-tools .hint { font-size: 11px; color: var(--dt-text-4); margin-right: 8px; }\n.dingtalk-image-input {\n  position: absolute !important;\n  width: 1px !important;\n  height: 1px !important;\n  opacity: 0 !important;\n  overflow: hidden !important;\n  pointer-events: none !important;\n}\n.dingtalk-send-btn {\n  height: 26px; padding: 0 14px; border: 0; border-radius: 5px;\n  background: #C5C9D0; color: #fff; font-size: 12px; cursor: pointer;\n  font-family: var(--dt-font);\n}\n.dingtalk-chat-tools { margin-left: auto; display: flex; gap: 2px; }\n.dingtalk-chat-tools .dingtalk-icon-btn { width: 32px; height: 32px; position: relative; }\n.dingtalk-chat-tools .dot,\n.dingtalk-composer-tools .dot {\n  position: absolute; top: 6px; right: 6px; width: 6px; height: 6px;\n  background: var(--dt-danger); border-radius: 50%;\n}\n.dingtalk-composer-tools .dingtalk-icon-btn { position: relative; }\n\n/* ---------- 输入区：钉钉外观，内容同步给后台原生 composer ---------- */\n.dingtalk-chat-compose {\n  position: relative;\n  z-index: 430;\n  flex-shrink: 0;\n  margin: 0;\n  min-height: 64px;\n  height: auto;\n  border: 0;\n  border-radius: 0;\n  background: transparent;\n  color: var(--dt-text-4);\n  display: flex; align-items: flex-start; gap: 8px;\n  padding: 10px 14px 4px;\n  cursor: text;\n  font-size: 14px;\n  font-family: var(--dt-font);\n  transition: color 0.15s;\n  pointer-events: auto !important;\n  width: 100%;\n  text-align: left;\n}\n.dingtalk-chat-compose:hover { color: var(--dt-text-1); }\n.dingtalk-chat-compose.busy { color: var(--dt-accent); }\n.dingtalk-chat-compose.error { color: var(--dt-danger); }\n.dingtalk-chat-compose svg { width: 16px; height: 16px; flex-shrink: 0; }\n.dingtalk-chat-panel[data-empty=\"1\"] .dingtalk-composer { display: none; }\n\n/* 锁定态：原生主区不要抢走点击；原生 composer 仅作为后台提交引擎 */\n.dingtalk-im-theme.dingtalk-locked #main-outlet-wrapper,\n.dingtalk-im-theme.dingtalk-locked #main-outlet {\n  pointer-events: none !important;\n}\n.dingtalk-im-theme.dingtalk-locked #reply-control:not(.open):not(.fullscreen):not(.edit-title) {\n  display: none !important;\n  pointer-events: none !important;\n  z-index: 0 !important;\n}\n.dingtalk-im-theme.dingtalk-locked #reply-control.open,\n.dingtalk-im-theme.dingtalk-locked #reply-control.edit-title,\n.dingtalk-im-theme.dingtalk-locked #reply-control.fullscreen {\n  display: block !important;\n  position: fixed !important;\n  inset: 0 auto auto -10000px !important;\n  width: 2px !important;\n  min-width: 0 !important;\n  max-width: 2px !important;\n  height: 2px !important;\n  min-height: 0 !important;\n  max-height: 2px !important;\n  overflow: hidden !important;\n  opacity: 0 !important;\n  visibility: hidden !important;\n  user-select: none !important;\n  clip-path: inset(50%) !important;\n  pointer-events: none !important;\n  box-shadow: none !important;\n}\n/* 原生编辑器可能把补全菜单挂到 body；IM 输入框不应被这些浮层打断。 */\n.dingtalk-im-theme.dingtalk-locked .autocomplete,\n.dingtalk-im-theme.dingtalk-locked .autocomplete-container,\n.dingtalk-im-theme.dingtalk-locked .d-editor-popup,\n.dingtalk-im-theme.dingtalk-locked .tag-chooser {\n  display: none !important;\n  visibility: hidden !important;\n  pointer-events: none !important;\n}\n\n/* ---------- native 模式悬浮恢复钮 ---------- */\n.dingtalk-mode-fab {\n  position: fixed; right: 20px; bottom: 20px; z-index: 10000;\n  width: 44px; height: 44px; border-radius: 50%;\n  background: #1677FF; color: #fff; border: none; cursor: pointer;\n  display: flex; align-items: center; justify-content: center;\n  box-shadow: 0 4px 14px rgba(51,112,255,0.4);\n}\n.dingtalk-mode-fab svg { width: 22px; height: 22px; }\n\n/* ---------- 聊天图片预览 ---------- */\nhtml.dingtalk-image-viewer-open,\nhtml.dingtalk-image-viewer-open body { overflow: hidden !important; }\n.dingtalk-image-viewer,\n.dingtalk-image-viewer * { box-sizing: border-box; }\n.dingtalk-image-viewer[hidden] { display: none !important; }\n.dingtalk-image-viewer {\n  position: fixed;\n  inset: 0;\n  z-index: 2147483000;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  background: rgba(10, 18, 29, .88);\n  backdrop-filter: blur(3px);\n  font-family: var(--dt-font);\n}\n.dingtalk-image-viewer-stage {\n  position: absolute;\n  inset: 70px 32px 56px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}\n.dingtalk-image-viewer-image {\n  display: block;\n  max-width: 100%;\n  max-height: 100%;\n  border-radius: 6px;\n  object-fit: contain;\n  box-shadow: 0 18px 60px rgba(0, 0, 0, .42);\n  transform: scale(var(--dingtalk-image-viewer-scale, 1));\n  transform-origin: center;\n  transition: transform 80ms ease-out;\n  user-select: none;\n  -webkit-user-drag: none;\n  will-change: transform;\n}\n.dingtalk-image-viewer-close {\n  position: fixed;\n  top: 20px;\n  right: 24px;\n  z-index: 2;\n  height: 40px;\n  display: inline-flex;\n  align-items: center;\n  gap: 7px;\n  padding: 0 14px;\n  border: 1px solid rgba(255, 255, 255, .28);\n  border-radius: 8px;\n  background: rgba(255, 255, 255, .13);\n  color: #FFFFFF;\n  font: 13px var(--dt-font);\n  cursor: pointer;\n}\n.dingtalk-image-viewer-close:hover,\n.dingtalk-image-viewer-close:focus-visible {\n  outline: none;\n  background: rgba(255, 255, 255, .24);\n}\n.dingtalk-image-viewer-close b { font-size: 24px; font-weight: 300; line-height: 1; }\n.dingtalk-image-viewer-zoom {\n  position: fixed;\n  top: 20px;\n  left: 24px;\n  z-index: 2;\n  height: 40px;\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n  padding: 0 13px;\n  border: 1px solid rgba(255, 255, 255, .18);\n  border-radius: 8px;\n  background: rgba(0, 0, 0, .28);\n  color: rgba(255, 255, 255, .68);\n  font-size: 12px;\n  pointer-events: none;\n}\n.dingtalk-image-viewer-zoom strong {\n  min-width: 38px;\n  color: #FFFFFF;\n  font-size: 13px;\n  font-variant-numeric: tabular-nums;\n  text-align: right;\n}\n.dingtalk-image-viewer-caption {\n  position: fixed;\n  left: 24px;\n  right: 24px;\n  bottom: 18px;\n  overflow: hidden;\n  color: rgba(255, 255, 255, .78);\n  font-size: 12px;\n  text-align: center;\n  white-space: nowrap;\n  text-overflow: ellipsis;\n  pointer-events: none;\n}\n\n/* ---------- splash ---------- */\n.dingtalk-im-theme #d-splash { background: var(--dt-bg) !important; }\n.dingtalk-im-theme #d-splash .preloader-image { display: none !important; }\n.dingtalk-im-theme #d-splash .splash-logo-container {\n  width: 96px !important; height: 96px !important;\n  background-image: var(--dt-splash-logo) !important;\n  background-size: contain !important;\n  background-repeat: no-repeat !important;\n  animation: none !important;\n}\n.dingtalk-im-theme #d-splash .dots { background-color: #1677FF !important; filter: none !important; }\n\n/* ---------- 窄屏降级 ---------- */\n@media (max-width: 1280px) {\n  .dingtalk-im-theme { --dt-list: 250px; }\n}\n@media (max-width: 1000px) {\n  .dingtalk-im-theme { --dt-nav2w: 0px !important; --dt-strip: 0px !important; }\n  .dingtalk-im-theme.dingtalk-locked .dingtalk-list-panel { width: calc(100% - var(--dt-nav)); left: var(--dt-nav); }\n  .dingtalk-im-theme.dingtalk-locked.dingtalk-topic-open .dingtalk-list-panel { display: none; }\n  .dingtalk-im-theme.dingtalk-locked:not(.dingtalk-topic-open) .dingtalk-chat-panel { display: none; }\n  .dingtalk-im-theme.dingtalk-locked .dingtalk-chat-panel { left: var(--dt-nav); }\n  .dingtalk-image-viewer-stage { inset: 68px 12px 44px; }\n  .dingtalk-image-viewer-close { top: 14px; right: 14px; }\n  .dingtalk-image-viewer-zoom { top: 14px; left: 14px; }\n}\n\n/* 钉钉经典桌面端视觉层。交互逻辑与 Discourse 数据层保持独立。 */\n\n.dingtalk-im-theme {\n  --dt-blue: #1677FF;\n  --dt-blue-hover: #0958D9;\n  --dt-blue-soft: #E6F4FF;\n  --dt-blue-chip: #BAE0FF;\n  --dt-title: #171B23;\n  --dt-accent: #1677FF;\n  --dt-accent-soft: #E6F4FF;\n  --dt-nav2-bg: #FFFFFF;\n  --dt-nav2-border: #E5E7EB;\n  --dt-text: #171B23;\n  --dt-text-2: #484B51;\n  --dt-text-3: #8A8F99;\n  --dt-text-4: #B0B4BE;\n  --dt-bg: #FFFFFF;\n  --dt-chat-bg: #F5F6F7;\n  --dt-hover: #F2F3F5;\n  --dt-active: #E6F4FF;\n  --dt-bubble-other: #FFFFFF;\n  --dt-bubble-me: #DCEEFF;\n  --dt-border: #E5E7EB;\n  --dt-border-strong: #D5D8DE;\n  --dt-danger: #FF4D4F;\n  --dt-rail-bg: #F5F6F7;\n  --dt-nav: 54px;\n  --dt-list: 256px;\n  --dt-header-h: 0px;\n  --dt-font: \"PingFang SC\", \"Microsoft YaHei UI\", \"Microsoft YaHei\", sans-serif;\n  --radius: 8px;\n}\n\n/* 浅色图标 rail */\n.dingtalk-rail {\n  top: 0;\n  padding: 14px 0 8px;\n  overflow: hidden;\n  background: #F5F6F7;\n  border-right: 1px solid #E5E7EB;\n}\n.dingtalk-rail-head {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 11px;\n  width: 100%;\n  padding: 0 0 8px;\n}\n.dingtalk-rail-head .me-chip {\n  position: relative;\n  width: 38px;\n  height: 38px;\n  flex: 0 0 auto;\n}\n.dingtalk-rail .dingtalk-rail-avatar {\n  width: 38px;\n  height: 38px;\n  border-radius: 8px;\n  background: #1677FF;\n  box-shadow: none;\n}\n.dingtalk-rail .dingtalk-rail-avatar.is-notif-pinned {\n  box-shadow: 0 0 0 2px #F5F6F7, 0 0 0 4px #1677FF;\n}\n.dingtalk-rail .dingtalk-rail-avatar-badge {\n  top: -7px;\n  right: -9px;\n  box-shadow: 0 0 0 2px #F5F6F7;\n}\n.dingtalk-rail-org-chip {\n  width: 32px;\n  height: 32px;\n  justify-content: center;\n  margin: 0;\n  padding: 0;\n  border-radius: 6px;\n  background: rgba(22, 119, 255, .08);\n}\n.dingtalk-rail-org-chip:hover { background: rgba(22, 119, 255, .14); }\n.dingtalk-rail-org-logo {\n  width: 26px;\n  height: 26px;\n  border-radius: 6px;\n  background: #1677FF;\n  font-size: 10px;\n}\n.dingtalk-rail-org-name,\n.dingtalk-rail-org-chip > svg { display: none; }\n.dingtalk-rail-items {\n  gap: 2px;\n  padding: 4px 5px;\n  overflow-x: hidden;\n}\n.dingtalk-rail-item {\n  height: 52px;\n  flex: 0 0 52px;\n  flex-direction: column;\n  justify-content: center;\n  gap: 3px;\n  padding: 5px 2px;\n  border-radius: 4px;\n  color: #AEB2B9;\n  font-size: 10px;\n  line-height: 1.15;\n  text-align: center;\n}\n.dingtalk-rail-item svg {\n  width: 21px;\n  height: 21px;\n  color: #B9BDC4;\n}\n.dingtalk-rail-item:hover { background: rgba(22, 119, 255, .08); }\n.dingtalk-rail-item.active,\n.dingtalk-rail-more.is-on {\n  color: #1677FF;\n  background: #E6F4FF;\n  box-shadow: none;\n}\n.dingtalk-rail-item.active svg,\n.dingtalk-rail-more.is-on svg { color: #1677FF; }\n.dingtalk-rail-item.active::before {\n  content: \"\";\n  position: absolute;\n  left: -5px;\n  top: 14px;\n  width: 3px;\n  height: 24px;\n  border-radius: 0 2px 2px 0;\n  background: #1677FF;\n}\n.dingtalk-rail-bottom { padding: 3px 5px 0; }\n.dingtalk-rail-badge {\n  top: 2px;\n  left: auto;\n  right: 3px;\n  box-shadow: 0 0 0 2px #F5F6F7;\n}\n.dingtalk-rail-resizer { display: none !important; }\n\n/* 通知浮层从头像右侧展开 */\n.dingtalk-im-theme.dingtalk-notif-open .user-menu.dingtalk-user-menu-float,\n.dingtalk-im-theme.dingtalk-notif-open .user-menu.revamped.menu-panel.dingtalk-user-menu-float,\n.dingtalk-im-theme.dingtalk-notif-open .user-menu.menu-panel.dingtalk-user-menu-float {\n  left: 62px !important;\n  top: 10px !important;\n  border: 1px solid #E1E1E1 !important;\n  border-radius: 6px !important;\n  box-shadow: 0 10px 32px rgba(0, 0, 0, .2) !important;\n}\n\n/* 会话栏 */\n.dingtalk-list-panel {\n  top: 0;\n  background: #F2F2F2;\n  border-right-color: #D5D5D5;\n}\n.dingtalk-list-search {\n  height: 60px;\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  padding: 12px 10px 8px;\n  flex: 0 0 60px;\n}\n.dingtalk-list-search form {\n  height: 30px;\n  min-width: 0;\n  flex: 1;\n  display: flex;\n  align-items: center;\n  gap: 7px;\n  padding: 0 9px;\n  border-radius: 4px;\n  background: #E2E2E2;\n  color: #8B8B8B;\n}\n.dingtalk-list-search form:focus-within {\n  background: #FFFFFF;\n  box-shadow: inset 0 0 0 1px #AFCDF5;\n}\n.dingtalk-list-search svg { width: 15px; height: 15px; flex: 0 0 auto; }\n.dingtalk-list-search input {\n  width: 100%;\n  height: 100%;\n  padding: 0;\n  border: 0;\n  outline: 0;\n  background: transparent;\n  color: #202020;\n  font: 12px var(--dt-font);\n}\n.dingtalk-list-search input::placeholder { color: #8C8C8C; }\n.dingtalk-list-add {\n  width: 30px;\n  height: 30px;\n  display: grid;\n  place-items: center;\n  flex: 0 0 auto;\n  padding: 0;\n  border: 0;\n  border-radius: 4px;\n  background: #DFDFDF;\n  color: #555;\n  cursor: pointer;\n}\n.dingtalk-list-add:hover { background: #D4D4D4; }\n.dingtalk-list-add svg { width: 17px; height: 17px; }\n.dingtalk-list-header {\n  height: 40px;\n  padding: 0 10px;\n  border-bottom: 1px solid #E2E2E2;\n}\n.dingtalk-list-chips {\n  gap: 16px;\n  padding: 0;\n  background: transparent;\n  border-radius: 0;\n}\n.dingtalk-chip {\n  position: relative;\n  height: 39px;\n  padding: 0 2px;\n  border-radius: 0;\n  color: #707070;\n}\n.dingtalk-chip.active {\n  color: #191919;\n  background: transparent;\n  box-shadow: none;\n}\n.dingtalk-chip.active::after {\n  content: \"\";\n  position: absolute;\n  left: 5px;\n  right: 5px;\n  bottom: 0;\n  height: 2px;\n  background: #1677FF;\n}\n.dingtalk-chip-icon { background: transparent; border-radius: 4px; }\n.dingtalk-chip-icon:hover { background: #E3E3E3; }\n.dingtalk-conv {\n  min-height: 62px;\n  gap: 10px;\n  padding: 9px 11px;\n}\n.dingtalk-conv:hover { background: #E5E5E5; }\n.dingtalk-conv.active { background: #D5D5D5; }\n.dingtalk-conv-avatar {\n  width: 42px;\n  height: 42px;\n  border-radius: 4px;\n}\n.dingtalk-conv-avatar.is-group,\n.dingtalk-conv-avatar.is-grid-mask { gap: 1px; padding: 1px; background: #FFFFFF; }\n.dingtalk-conv-info { justify-content: center; gap: 5px; }\n.dingtalk-conv-name { font-size: 13px; font-weight: 400; }\n.dingtalk-conv-msg,\n.dingtalk-conv-time { font-size: 11px; }\n.dingtalk-conv-tag {\n  color: #1677FF;\n  background: #E8F2FF;\n  border-color: #BDD8FA;\n}\n\n/* 聊天区 */\n.dingtalk-chat-panel { top: 0; background: #F5F5F5; }\n.dingtalk-chat-header {\n  height: 62px;\n  padding: 0 22px;\n  background: #F5F5F5;\n  border-bottom-color: #E2E2E2;\n}\n.dingtalk-chat-title { font-size: 15px; font-weight: 500; }\n.dingtalk-chat-sub { color: #999; }\n.dingtalk-chat-avatar { border-radius: 4px; }\n.dingtalk-chat-body { padding: 22px 30px; gap: 18px; }\n.dingtalk-msg { max-width: min(76%, 820px); gap: 11px; }\n.dingtalk-msg-avatar {\n  width: 38px;\n  height: 38px;\n  border-radius: 4px;\n}\n.dingtalk-msg-name { margin-bottom: 5px; color: #999; }\n.dingtalk-msg-bubble {\n  position: relative;\n  padding: 9px 12px;\n  border-radius: 4px !important;\n  font-size: 14px;\n  line-height: 1.62;\n  box-shadow: none !important;\n}\n.dingtalk-msg-other .dingtalk-msg-bubble::before,\n.dingtalk-msg-me .dingtalk-msg-bubble::before {\n  content: \"\";\n  position: absolute;\n  top: 12px;\n  width: 0;\n  height: 0;\n  border-top: 6px solid transparent;\n  border-bottom: 6px solid transparent;\n}\n.dingtalk-msg-other .dingtalk-msg-bubble::before {\n  left: -7px;\n  border-right: 8px solid #FFFFFF;\n}\n.dingtalk-msg-me .dingtalk-msg-bubble::before {\n  right: -7px;\n  border-left: 8px solid #1677FF;\n}\n.dingtalk-msg-bubble blockquote {\n  border-left-color: #1677FF;\n  background: rgba(38, 126, 240, .06);\n}\n.dingtalk-msg-meta { color: #AAA; }\n.dingtalk-msg-tools { border-radius: 4px; }\n\n/* 钉钉底部编辑区 */\n.dingtalk-composer {\n  min-height: 142px;\n  padding: 0;\n  background: #FFFFFF;\n  border-top: 1px solid #DFDFDF;\n}\n.dingtalk-composer-card {\n  min-height: 141px;\n  display: flex;\n  flex-direction: column;\n  border: 0;\n  border-radius: 0;\n  background: #FFFFFF;\n}\n.dingtalk-composer-card:hover { border: 0; box-shadow: none; }\n.dingtalk-chat-compose {\n  order: 2;\n  min-height: 82px;\n  padding: 7px 18px;\n  color: #B1B1B1;\n}\n.dingtalk-composer-tools {\n  order: 1;\n  padding: 7px 13px 0;\n}\n.dingtalk-send-btn {\n  order: 3;\n  align-self: flex-end;\n  margin: auto 18px 12px 0;\n  height: 28px;\n  padding: 0 18px;\n  color: #777;\n  background: #F0F0F0;\n  border: 1px solid #DEDEDE;\n}\n.dingtalk-mode-fab {\n  background: #1677FF;\n  border-radius: 6px;\n  box-shadow: 0 5px 18px rgba(38, 126, 240, .32);\n}\n.dingtalk-im-theme #d-splash .dots { background-color: #1677FF !important; }\n\n@media (max-width: 1280px) {\n  .dingtalk-im-theme { --dt-list: 280px; }\n}\n@media (max-width: 1000px) {\n  .dingtalk-im-theme.dingtalk-locked .dingtalk-chat-panel { left: var(--dt-nav); }\n}\n\n/* 钉钉 7.x：以 2026 年桌面客户端展开导航版为视觉基准。 */\n\n.dingtalk-im-theme {\n  --dt-blue: #1677FF;\n  --dt-blue-hover: #0958D9;\n  --dt-blue-soft: #E6F4FF;\n  --dt-accent: #1677FF;\n  --dt-accent-soft: #E6F4FF;\n  --dt-text: #171B23;\n  --dt-text-2: #484B51;\n  --dt-text-3: #8A8F99;\n  --dt-text-4: #B0B4BE;\n  --dt-chat-bg: #F5F6F7;\n  --dt-hover: #F2F3F5;\n  --dt-active: #E6F4FF;\n  --dt-bubble-other: #FFFFFF;\n  --dt-bubble-me: #DCEEFF;\n  --dt-border: #E5E7EB;\n  --dt-border-strong: #D5D8DE;\n  --dt-rail-bg: #F5F6F7;\n  --dt-nav: 54px;\n  --dt-list: 256px;\n  --dt-members: 192px;\n  --dt-font: \"PingFang SC\", \"Microsoft YaHei UI\", \"Microsoft YaHei\", \"Helvetica Neue\", -apple-system, sans-serif;\n}\n\n/* 左侧窄图标导航（钉钉 7.x：浅灰底、图标居中） */\n.dingtalk-rail {\n  top: 0;\n  padding: 10px 0 8px;\n  align-items: center;\n  overflow: hidden;\n  background: #F5F6F7;\n  border-right: 1px solid #E5E7EB;\n  color: #484B51;\n}\n.dingtalk-rail-head {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 0;\n  padding: 2px 0 10px;\n  flex: 0 0 auto;\n}\n.dingtalk-rail-head .me-chip { width: 34px; height: 34px; flex: 0 0 34px; }\n.dingtalk-rail .dingtalk-rail-avatar {\n  width: 34px;\n  height: 34px;\n  border-radius: 8px;\n  font-size: 12px;\n}\n.dingtalk-current-user-name {\n  display: none;\n}\n.dingtalk-rail-org-chip[hidden] { display: none !important; }\n.dingtalk-rail-items {\n  flex: 0 0 auto;\n  width: 100%;\n  gap: 2px;\n  padding: 2px 0 8px;\n  overflow: visible;\n}\n.dingtalk-rail-item {\n  width: 38px;\n  height: 38px;\n  min-height: 38px;\n  flex: 0 0 38px;\n  flex-direction: column;\n  justify-content: center;\n  gap: 0;\n  padding: 0;\n  margin: 0 auto;\n  border-radius: 10px;\n  color: #5F6570;\n  font-size: 0;\n  line-height: 1;\n  text-align: center;\n}\n.dingtalk-rail-item > span { display: none; }\n.dingtalk-rail-item svg { width: 21px; height: 21px; color: #7A8190; }\n.dingtalk-rail-item:hover { background: rgba(22, 119, 255, .08); }\n.dingtalk-rail-item.active,\n.dingtalk-rail-more.is-on {\n  color: #1677FF;\n  background: #E6F4FF;\n  box-shadow: none;\n}\n.dingtalk-rail-item.active svg,\n.dingtalk-rail-more.is-on svg { color: #1677FF; }\n.dingtalk-rail-item.active::before { display: none; }\n.dingtalk-rail-badge {\n  top: 0;\n  left: 26px;\n  right: auto;\n  height: 16px;\n  min-width: 16px;\n  line-height: 16px;\n  border-radius: 8px;\n  border: 2px solid #F5F6F7;\n  box-shadow: none;\n  background-clip: padding-box;\n}\n.dingtalk-rail-dot {\n  position: absolute;\n  right: 5px;\n  top: 5px;\n  width: 7px;\n  height: 7px;\n  border-radius: 50%;\n  background: #FF574F;\n}\n/* 窄图标栏：会话分组行收起（分组筛选在会话列表顶部 chips 保留） */\n.dingtalk-rail-groups { display: none; }\n.dingtalk-rail-bottom { padding: 4px 0 6px; display: flex; justify-content: center; }\n.dingtalk-rail-bottom .dingtalk-rail-item { color: #5F6570; }\n/* 钉钉 7.x rail 固定宽度：禁用拖宽 */\n.dingtalk-rail-resizer { display: none !important; }\n/* 原生“更多”菜单以内联浮层挂在侧栏中，必须覆盖侧栏的透明背景重置。 */\nhtml.dingtalk-im-theme body .sidebar-wrapper .sidebar-more-section-content {\n  z-index: 1200 !important;\n  isolation: isolate;\n}\nhtml.dingtalk-im-theme body .sidebar-wrapper .sidebar-more-section-content .fk-d-menu__inner-content,\nhtml.dingtalk-im-theme body .sidebar-wrapper .sidebar-more-section-content > .dropdown-menu {\n  min-width: 210px;\n  overflow: hidden;\n  background-color: #FFFFFF !important;\n  border-color: #D6DEE8 !important;\n  box-shadow: 0 8px 24px rgba(44, 71, 105, .18) !important;\n}\nhtml.dingtalk-im-theme body .sidebar-wrapper .sidebar-more-section-content .dropdown-menu {\n  display: flex !important;\n  flex-direction: column !important;\n  width: 100%;\n  margin: 0 !important;\n  background-color: #FFFFFF !important;\n}\nhtml.dingtalk-im-theme body .sidebar-wrapper .sidebar-more-section-content .dropdown-menu__item {\n  position: relative !important;\n  display: flex !important;\n  min-height: 32px !important;\n  flex: 0 0 auto !important;\n}\nhtml.dingtalk-im-theme body .sidebar-wrapper .sidebar-more-section-content .sidebar-section-link {\n  position: relative !important;\n  display: flex !important;\n  min-height: 32px !important;\n  align-items: center !important;\n}\n.dingtalk-im-theme.dingtalk-notif-open .user-menu.dingtalk-user-menu-float,\n.dingtalk-im-theme.dingtalk-notif-open .user-menu.revamped.menu-panel.dingtalk-user-menu-float,\n.dingtalk-im-theme.dingtalk-notif-open .user-menu.menu-panel.dingtalk-user-menu-float {\n  left: calc(var(--dt-nav) + 8px) !important;\n  top: 10px !important;\n}\n\n/* 会话列表 */\n.dingtalk-list-panel {\n  top: 0;\n  background: #F4F7FB;\n  border-right-color: #D6DEE8;\n}\n.dingtalk-list-search {\n  height: 62px;\n  flex: 0 0 62px;\n  padding: 14px 16px 10px;\n  gap: 8px;\n}\n.dingtalk-list-search form {\n  height: 34px;\n  padding: 0 11px;\n  margin: 0 !important;\n  border: 0 !important;\n  border-radius: 7px;\n  background: #E5EAF0;\n  box-shadow: none;\n  box-sizing: border-box;\n}\n.dingtalk-list-search form:focus-within {\n  background: #FFFFFF;\n  box-shadow: inset 0 0 0 1px #A9C9F6;\n}\n.dingtalk-list-search form > input[type=\"search\"] {\n  appearance: none !important;\n  -webkit-appearance: none !important;\n  display: block;\n  min-width: 0 !important;\n  width: 100% !important;\n  height: 100% !important;\n  margin: 0 !important;\n  padding: 0 !important;\n  border: 0 !important;\n  border-radius: 0 !important;\n  outline: 0 !important;\n  background: transparent !important;\n  box-shadow: none !important;\n  color: #26384E !important;\n  font-family: var(--dt-font) !important;\n  font-size: 13px !important;\n  font-weight: 400 !important;\n  line-height: normal !important;\n}\n.dingtalk-list-search form > input[type=\"search\"]::-webkit-search-decoration,\n.dingtalk-list-search form > input[type=\"search\"]::-webkit-search-cancel-button {\n  display: none !important;\n  appearance: none !important;\n  -webkit-appearance: none !important;\n}\n.dingtalk-list-add {\n  width: 34px;\n  height: 34px;\n  border-radius: 7px;\n  background: #E5EAF0;\n}\n.dingtalk-list-header { display: none !important; }\n.dingtalk-list-nav {\n  position: absolute;\n  top: 58px;\n  left: 10px;\n  right: 10px;\n  z-index: 5;\n  border: 1px solid #DCE3EC;\n  border-radius: 8px;\n  background: #FFFFFF;\n  box-shadow: 0 8px 24px rgba(44, 71, 105, .16);\n}\n.dingtalk-conv {\n  min-height: 62px;\n  gap: 10px;\n  padding: 8px 13px;\n  border-radius: 0;\n}\n.dingtalk-conv:hover { background: #E8EEF6; }\n.dingtalk-conv.active { background: #4B8FF7; }\n.dingtalk-conv-avatar { width: 42px; height: 42px; border-radius: 6px; }\n.dingtalk-conv-info { justify-content: center; gap: 4px; }\n.dingtalk-conv-name { color: #1B2A3B; font-size: 13px; font-weight: 500; }\n.dingtalk-conv-msg,\n.dingtalk-conv-time { color: #8A98AA; font-size: 11px; }\n.dingtalk-conv.active .dingtalk-conv-name,\n.dingtalk-conv.active .dingtalk-conv-msg,\n.dingtalk-conv.active .dingtalk-conv-time { color: #FFFFFF !important; }\n.dingtalk-conv.active .dingtalk-conv-tag {\n  color: #FFFFFF;\n  border-color: rgba(255,255,255,.45);\n  background: rgba(255,255,255,.18);\n}\n.dingtalk-conv-tag {\n  color: #2C79E9;\n  border-color: #B8D5FA;\n  background: #E8F2FF;\n}\n.dingtalk-list-resizer { top: 0; }\n\n/* 聊天主区 */\n.dingtalk-chat-panel {\n  top: 0;\n  right: 0;\n  background: #F1F4F8;\n  transition: right .16s ease;\n}\n.dingtalk-im-theme.dingtalk-members-open .dingtalk-chat-panel { right: var(--dt-members); }\n.dingtalk-chat-header {\n  height: 80px;\n  padding: 0 17px;\n  background: #FFFFFF;\n  border-bottom-color: #DCE3EB;\n}\n.dingtalk-chat-avatar { display: none !important; }\n.dingtalk-chat-title { color: #111827; font-size: 17px; font-weight: 700; }\n.dingtalk-chat-sub { margin-top: 4px; color: #75849A; font-size: 11px; }\n.dingtalk-chat-title-row { gap: 7px; }\n.dingtalk-chat-count { color: #8795A7; }\n.dingtalk-chat-chip { border-radius: 3px; }\n.dingtalk-chat-tools { gap: 1px; }\n.dingtalk-chat-body {\n  padding: 18px 17px 24px;\n  gap: 15px;\n  background-color: #F1F4F8;\n  background-image: none;\n  background-repeat: repeat;\n  background-position: 0 0;\n  background-size: 300px 160px;\n}\n.dingtalk-watermark-settings.is-on {\n  color: #1677FF;\n  background: #E3EFFF;\n}\n.dingtalk-watermark-panel[hidden] { display: none !important; }\n.dingtalk-watermark-panel {\n  position: absolute;\n  top: 66px;\n  right: 16px;\n  z-index: 500;\n  width: 310px;\n  padding: 16px;\n  border: 1px solid #D6DEE8;\n  border-radius: 10px;\n  background: #FFFFFF;\n  box-shadow: 0 12px 34px rgba(36, 58, 86, .18);\n  color: #25364B;\n  font: 13px var(--dt-font);\n}\n.dingtalk-watermark-head,\n.dingtalk-watermark-switch-row,\n.dingtalk-watermark-actions {\n  display: flex;\n  align-items: center;\n}\n.dingtalk-watermark-head { justify-content: space-between; margin-bottom: 14px; }\n.dingtalk-watermark-head strong { color: #172033; font-size: 15px; }\n.dingtalk-watermark-close {\n  width: 26px;\n  height: 26px;\n  border: 0;\n  border-radius: 5px;\n  background: transparent;\n  color: #7D8B9D;\n  font-size: 20px;\n  line-height: 24px;\n  cursor: pointer;\n}\n.dingtalk-watermark-close:hover { background: #EEF3F8; }\n.dingtalk-watermark-switch-row {\n  justify-content: space-between;\n  margin-bottom: 14px;\n  cursor: pointer;\n}\n.dingtalk-watermark-switch {\n  position: relative;\n  width: 38px;\n  height: 22px;\n  flex: 0 0 38px;\n}\n.dingtalk-watermark-switch input {\n  position: absolute;\n  width: 1px;\n  height: 1px;\n  opacity: 0;\n}\n.dingtalk-watermark-switch i {\n  position: absolute;\n  inset: 0;\n  border-radius: 12px;\n  background: #C5CED9;\n  transition: background .16s ease;\n}\n.dingtalk-watermark-switch i::after {\n  content: \"\";\n  position: absolute;\n  top: 3px;\n  left: 3px;\n  width: 16px;\n  height: 16px;\n  border-radius: 50%;\n  background: #FFFFFF;\n  box-shadow: 0 1px 3px rgba(35, 52, 72, .24);\n  transition: transform .16s ease;\n}\n.dingtalk-watermark-switch input:checked + i { background: #1677FF; }\n.dingtalk-watermark-switch input:checked + i::after { transform: translateX(16px); }\n.dingtalk-watermark-switch input:focus-visible + i { outline: 2px solid #9CC5FF; outline-offset: 2px; }\n.dingtalk-watermark-field { display: block; }\n.dingtalk-watermark-field > span { display: block; margin-bottom: 7px; color: #536378; }\n.dingtalk-watermark-text {\n  width: 100%;\n  height: 36px;\n  padding: 0 10px;\n  border: 1px solid #C9D3DF;\n  border-radius: 6px;\n  outline: none;\n  background: #FFFFFF;\n  color: #172033;\n  font: 13px var(--dt-font);\n  box-sizing: border-box;\n}\n.dingtalk-watermark-text:focus { border-color: #1677FF; box-shadow: 0 0 0 2px rgba(22, 119, 255,.13); }\n.dingtalk-watermark-hint { margin-top: 7px; color: #8B98AA; font-size: 11px; line-height: 1.5; }\n.dingtalk-watermark-error { min-height: 18px; margin-top: 5px; color: #D84C4C; font-size: 11px; }\n.dingtalk-watermark-actions { justify-content: flex-end; gap: 8px; margin-top: 8px; }\n.dingtalk-watermark-actions button {\n  min-width: 64px;\n  height: 32px;\n  border: 1px solid #CCD6E2;\n  border-radius: 6px;\n  background: #FFFFFF;\n  color: #526175;\n  font: 13px var(--dt-font);\n  cursor: pointer;\n}\n.dingtalk-watermark-actions .dingtalk-watermark-save {\n  border-color: #1677FF;\n  background: #1677FF;\n  color: #FFFFFF;\n}\n.dingtalk-watermark-actions .dingtalk-watermark-save:hover { background: #2F78E8; }\n.dingtalk-msg { max-width: 82%; gap: 9px; }\n.dingtalk-msg-avatar { width: 34px; height: 34px; border-radius: 5px; }\n.dingtalk-msg-name { color: #7F8EA2; font-size: 11px; }\n.dingtalk-msg-bubble {\n  padding: 8px 11px;\n  border-radius: 5px !important;\n  font-size: 13px;\n  line-height: 1.55;\n}\n.dingtalk-msg-other .dingtalk-msg-bubble { background: #E4E7EC; }\n.dingtalk-msg-me .dingtalk-msg-bubble { background: #BDE4FF; }\n.dingtalk-msg-other .dingtalk-msg-bubble::before { border-right-color: #E4E7EC; }\n.dingtalk-msg-me .dingtalk-msg-bubble::before { border-left-color: #BDE4FF; }\n.dingtalk-msg-meta { color: #9AA7B8; }\n.dingtalk-msg-time-sep { color: #94A2B4; }\n.dingtalk-pinned-banner {\n  min-height: 58px;\n  display: flex;\n  align-items: center;\n  gap: 9px;\n  margin: 6px 5px 0;\n  padding: 7px 12px;\n  flex: 0 0 auto;\n  border: 1px solid #BFD9FA;\n  border-radius: 5px;\n  background: #DDEEFF;\n  color: #3D536D;\n  font-size: 12px;\n}\n.dingtalk-pinned-avatar {\n  width: 30px;\n  height: 30px;\n  display: grid;\n  place-items: center;\n  flex: 0 0 30px;\n  border-radius: 4px;\n  background: #1677FF;\n  color: #FFFFFF;\n  font-weight: 700;\n}\n.dingtalk-pinned-content { min-width: 0; display: flex; flex-direction: column; gap: 3px; }\n.dingtalk-pinned-content b { color: #38516D; font-weight: 500; }\n.dingtalk-pinned-content span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }\n.dingtalk-pinned-close { margin-left: auto; border: 0; background: transparent; color: #8291A4; cursor: pointer; }\n.dingtalk-composer {\n  min-height: 174px;\n  padding: 0 16px 13px;\n  background: #F1F4F8;\n  border-top: 0;\n}\n.dingtalk-composer-card {\n  min-height: 160px;\n  position: relative;\n  border: 1px solid #D6DEE8;\n  border-radius: 8px;\n  background: #FFFFFF;\n  box-shadow: 0 1px 2px rgba(34,55,80,.03);\n  cursor: text;\n}\n.dingtalk-composer-card:hover { border: 1px solid #B8D0EF; box-shadow: none; }\n.dingtalk-composer-tools { padding: 9px 10px 1px; }\ntextarea.dingtalk-chat-compose {\n  order: 3;\n  display: block;\n  box-sizing: border-box;\n  min-height: 96px;\n  max-height: 180px;\n  padding: 8px 12px 12px;\n  resize: none;\n  overflow-y: auto;\n  outline: 0;\n  color: #1F2D3D;\n  line-height: 1.55;\n  cursor: text;\n}\ntextarea.dingtalk-chat-compose::placeholder { color: #A8B0BC; opacity: 1; }\ntextarea.dingtalk-chat-compose:focus { color: #1F2D3D; }\n.dingtalk-compose-status {\n  min-width: 0;\n  margin-left: 6px;\n  overflow: hidden;\n  color: #8795A8;\n  font-size: 11px;\n  white-space: nowrap;\n  text-overflow: ellipsis;\n}\n.dingtalk-compose-status.busy { color: #1677FF; }\n.dingtalk-compose-status.error { color: #E45C5C; }\n.dingtalk-compose-status.success { color: #31A05D; }\n.dingtalk-reply-target {\n  order: 2;\n  min-height: 26px;\n  margin: 4px 12px 0;\n  padding: 4px 8px;\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  border-left: 2px solid #1677FF;\n  background: #F3F7FC;\n  color: #65758A;\n  font-size: 11px;\n}\n.dingtalk-reply-target[hidden] { display: none !important; }\n.dingtalk-reply-target span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }\n.dingtalk-reply-cancel {\n  margin-left: auto;\n  padding: 0 2px;\n  border: 0;\n  background: transparent;\n  color: #8795A8;\n  cursor: pointer;\n}\n.dingtalk-send-btn {\n  margin: 0 4px 0 8px;\n  align-self: center;\n  color: #A8B0BC;\n  background: transparent;\n  border: 0;\n  cursor: default;\n}\n.dingtalk-send-btn:not(:disabled) { color: #1677FF; cursor: pointer; }\n.dingtalk-send-btn:not(:disabled):hover { background: #EEF5FF; }\n\n/* 本人消息编辑弹窗。 */\n.dingtalk-edit-dialog,\n.dingtalk-edit-dialog * { box-sizing: border-box; }\n.dingtalk-edit-dialog[hidden] { display: none !important; }\n.dingtalk-edit-dialog {\n  position: fixed;\n  inset: 0;\n  z-index: 12000;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 20px;\n  background: rgba(24, 35, 49, .42);\n  font-family: var(--dt-font);\n}\n.dingtalk-edit-dialog-card {\n  width: min(560px, calc(100vw - 32px));\n  max-height: calc(100vh - 40px);\n  display: flex;\n  flex-direction: column;\n  padding: 18px;\n  border: 1px solid #D6DEE8;\n  border-radius: 10px;\n  background: #FFFFFF;\n  box-shadow: 0 18px 50px rgba(30, 48, 71, .24);\n  color: #172033;\n}\n.dingtalk-edit-dialog-head,\n.dingtalk-edit-dialog-actions {\n  display: flex;\n  align-items: center;\n}\n.dingtalk-edit-dialog-head { justify-content: space-between; margin-bottom: 12px; }\n.dingtalk-edit-dialog-title { font-size: 16px; font-weight: 600; }\n.dingtalk-edit-dialog-close {\n  width: 28px;\n  height: 28px;\n  padding: 0;\n  border: 0;\n  border-radius: 5px;\n  background: transparent;\n  color: #7D8B9D;\n  font-size: 21px;\n  line-height: 26px;\n  cursor: pointer;\n}\n.dingtalk-edit-dialog-close:hover { background: #EEF3F8; }\n.dingtalk-edit-input {\n  width: 100%;\n  min-height: 180px;\n  max-height: 55vh;\n  padding: 11px 12px;\n  resize: vertical;\n  border: 1px solid #C9D3DF;\n  border-radius: 7px;\n  outline: 0;\n  background: #FFFFFF;\n  color: #172033;\n  font: 14px/1.6 var(--dt-font);\n}\n.dingtalk-edit-input:focus { border-color: #1677FF; box-shadow: 0 0 0 2px rgba(22, 119, 255,.13); }\n.dingtalk-edit-status { min-height: 20px; padding-top: 6px; color: #8795A8; font-size: 12px; }\n.dingtalk-edit-status.error { color: #D84C4C; }\n.dingtalk-edit-status.busy { color: #1677FF; }\n.dingtalk-edit-status.success { color: #07A35A; }\n.dingtalk-edit-dialog-actions { justify-content: flex-end; gap: 8px; }\n.dingtalk-edit-dialog-actions button {\n  min-width: 68px;\n  height: 32px;\n  border: 1px solid #CCD6E2;\n  border-radius: 6px;\n  background: #FFFFFF;\n  color: #526175;\n  font: 13px var(--dt-font);\n  cursor: pointer;\n}\n.dingtalk-edit-dialog-actions .dingtalk-edit-save {\n  border-color: #1677FF;\n  background: #1677FF;\n  color: #FFFFFF;\n}\n.dingtalk-edit-dialog-actions .dingtalk-edit-save:disabled { opacity: .5; cursor: default; }\n\n/* 最终兜底：后续响应式规则也不能把后台原生编辑器带回屏幕。 */\n.dingtalk-im-theme.dingtalk-locked #reply-control.open,\n.dingtalk-im-theme.dingtalk-locked #reply-control.edit-title,\n.dingtalk-im-theme.dingtalk-locked #reply-control.fullscreen {\n  inset: 0 auto auto -10000px !important;\n  right: auto !important;\n  width: 2px !important;\n  height: 2px !important;\n  opacity: 0 !important;\n  visibility: hidden !important;\n  clip-path: inset(50%) !important;\n  pointer-events: none !important;\n}\n\n/* 右侧群成员栏 */\n.dingtalk-member-panel {\n  position: fixed;\n  top: 0;\n  right: 0;\n  bottom: 0;\n  width: var(--dt-members);\n  z-index: 421;\n  display: flex;\n  flex-direction: column;\n  background: #FFFFFF;\n  border-left: 1px solid #D8E0E9;\n  font-family: var(--dt-font);\n}\n.dingtalk-member-header {\n  height: 80px;\n  display: flex;\n  align-items: flex-end;\n  justify-content: space-between;\n  padding: 0 12px 10px;\n  flex: 0 0 80px;\n  border-bottom: 1px solid #E2E7ED;\n  color: #536378;\n  font-size: 12px;\n}\n.dingtalk-member-header b { font-weight: 400; }\n.dingtalk-member-actions { display: flex; gap: 8px; color: #697B92; }\n.dingtalk-member-actions svg { width: 14px; height: 14px; }\n.dingtalk-member-body { flex: 1; overflow-y: auto; padding: 8px 10px 18px; }\n.dingtalk-member-section + .dingtalk-member-section { margin-top: 10px; }\n.dingtalk-member-section-title { padding: 4px 0 6px; color: #D99016; font-size: 11px; }\n.dingtalk-member-section + .dingtalk-member-section .dingtalk-member-section-title { color: #42A45D; }\n.dingtalk-member-row { height: 28px; display: flex; align-items: center; gap: 7px; min-width: 0; }\n.dingtalk-member-avatar {\n  width: 18px;\n  height: 18px;\n  display: grid;\n  place-items: center;\n  flex: 0 0 18px;\n  overflow: hidden;\n  border-radius: 3px;\n  color: #FFFFFF;\n  font-size: 8px;\n  font-weight: 700;\n}\n.dingtalk-member-avatar img { width: 100%; height: 100%; object-fit: cover; }\n.dingtalk-member-name { min-width: 0; overflow: hidden; color: #25364B; font-size: 11px; white-space: nowrap; text-overflow: ellipsis; }\n.dingtalk-member-role { margin-left: auto; padding: 1px 4px; border-radius: 3px; background: #EEF2F7; color: #8C98A8; font-size: 9px; }\n@media (max-width: 1100px) {\n  .dingtalk-member-panel { display: none; }\n  .dingtalk-im-theme.dingtalk-members-open .dingtalk-chat-panel { right: 0; }\n}\n@media (max-width: 1000px) {\n  .dingtalk-im-theme { --dt-nav: 68px !important; }\n  .dingtalk-current-user-name,\n  .dingtalk-rail-item > span,\n  .dingtalk-rail-groups,\n  .dingtalk-rail-bottom span { display: none !important; }\n  .dingtalk-rail-head { justify-content: center; padding: 0; }\n  .dingtalk-rail-items { padding: 4px 8px; }\n  .dingtalk-rail-item { justify-content: center; padding: 0; }\n  .dingtalk-watermark-panel { right: 10px; width: min(310px, calc(100vw - 96px)); }\n}\n\n/* 钉钉深色模式：使用官方深色配色表中的分层灰阶与 #1668DC 强调色。 */\n\n.dingtalk-im-theme.dingtalk-dark {\n  color-scheme: dark !important;\n  --dt-blue: #1668DC;\n  --dt-blue-hover: #4D9CFF;\n  --dt-blue-soft: rgba(22, 104, 220, .16);\n  --dt-blue-chip: #173153;\n  --dt-title: #1668DC;\n  --dt-accent: #1668DC;\n  --dt-accent-soft: rgba(22, 104, 220, .16);\n  --dt-nav2-bg: #101011;\n  --dt-nav2-border: #2A2C2E;\n  --dt-text: #F7F7F7;\n  --dt-text-2: rgba(250, 252, 255, .72);\n  --dt-text-3: rgba(250, 252, 255, .55);\n  --dt-text-4: rgba(250, 252, 255, .4);\n  --dt-bg: #101011;\n  --dt-chat-bg: #101011;\n  --dt-hover: #272829;\n  --dt-active: rgba(22, 104, 220, .25);\n  --dt-bubble-other: #303031;\n  --dt-bubble-me: #093159;\n  --dt-border: rgba(255, 255, 255, .1);\n  --dt-border-strong: rgba(255, 255, 255, .2);\n  --dt-danger: #FF5962;\n  --dt-rail-bg: #000000;\n  --dt-surface-0: #000000;\n  --dt-surface-1: #101011;\n  --dt-surface-2: #181819;\n  --dt-surface-3: #202021;\n  --dt-surface-4: #2C2C2D;\n  --dt-divider: #2A2C2E;\n  --primary: #F7F7F7;\n  --primary-medium: rgba(250, 252, 255, .72);\n  --primary-low: rgba(250, 252, 255, .55);\n  --secondary: #101011;\n  --tertiary: #1668DC;\n  --header_background: #101011;\n  --header_primary: #F7F7F7;\n  --d-hover: #272829;\n  --d-sidebar-background: #101011;\n  --d-sidebar-border-color: #2A2C2E;\n}\n\nhtml.dingtalk-im-theme.dingtalk-dark,\nhtml.dingtalk-im-theme.dingtalk-dark body {\n  color-scheme: dark !important;\n  background: var(--dt-surface-0) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark #main-outlet-wrapper,\nhtml.dingtalk-im-theme.dingtalk-dark #main-outlet {\n  background: var(--dt-surface-0) !important;\n  color: var(--dt-text) !important;\n}\n\n/* 原生展开栏与通知菜单 */\nhtml.dingtalk-im-theme.dingtalk-dark body .sidebar-wrapper {\n  background-color: var(--dt-surface-1) !important;\n  border-right-color: var(--dt-divider) !important;\n  color: var(--dt-text) !important;\n  --primary: #F7F7F7;\n  --primary-medium: rgba(250, 252, 255, .72);\n  --primary-low: rgba(250, 252, 255, .55);\n  --primary-low-mid: #595B5E;\n  --primary-very-low: #1F2022;\n  --primary-50: #161718;\n  --primary-100: #1B1C1D;\n  --primary-200: #2A2C2E;\n  --primary-300: #3F4143;\n  --secondary: #101011;\n  --tertiary: #1668DC;\n  --quaternary: #1668DC;\n  --d-hover: #272829;\n  --d-sidebar-background: #101011;\n  --d-sidebar-border-color: #2A2C2E;\n}\nhtml.dingtalk-im-theme.dingtalk-dark body .sidebar-wrapper .sidebar-section-link {\n  color: rgba(250, 252, 255, .72) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark body .sidebar-wrapper .sidebar-section-link:hover {\n  background-color: #272829 !important;\n  color: #F7F7F7 !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark body .sidebar-wrapper .sidebar-section-link.active {\n  background-color: rgba(22, 104, 220, .2) !important;\n  color: #1668DC !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark body .sidebar-wrapper .sidebar-more-section-content .fk-d-menu__inner-content,\nhtml.dingtalk-im-theme.dingtalk-dark body .sidebar-wrapper .sidebar-more-section-content > .dropdown-menu,\nhtml.dingtalk-im-theme.dingtalk-dark body .sidebar-wrapper .sidebar-more-section-content .dropdown-menu {\n  background-color: var(--dt-surface-3) !important;\n  border-color: var(--dt-divider) !important;\n  box-shadow: 0 10px 28px rgba(0, 0, 0, .45) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .user-menu.dingtalk-user-menu-float,\nhtml.dingtalk-im-theme.dingtalk-dark .user-menu.revamped.menu-panel.dingtalk-user-menu-float,\nhtml.dingtalk-im-theme.dingtalk-dark .user-menu.menu-panel.dingtalk-user-menu-float {\n  background: var(--dt-surface-3) !important;\n  border-color: var(--dt-divider) !important;\n  color: var(--dt-text) !important;\n  box-shadow: 0 12px 32px rgba(0, 0, 0, .45) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .user-menu.dingtalk-user-menu-float * {\n  color: inherit;\n  border-color: var(--dt-divider);\n}\n\n/* 工作台导航 */\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail {\n  background: var(--dt-surface-0) !important;\n  border-right-color: var(--dt-divider) !important;\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-current-user-name,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-current-user-name {\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-avatar {\n  background: #1668DC !important;\n  color: #FFFFFF !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-avatar.is-notif-pinned {\n  box-shadow: 0 0 0 2px var(--dt-surface-0), 0 0 0 4px #2DC252 !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-avatar-badge {\n  box-shadow: 0 0 0 2px var(--dt-surface-0) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-org-chip {\n  background: rgba(255, 255, 255, .05);\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-org-chip:hover {\n  background: rgba(255, 255, 255, .1);\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-org-logo {\n  background: linear-gradient(145deg, #4D9CFF, #235BA3);\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-item,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-group-item {\n  color: rgba(250, 252, 255, .72) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-item svg,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-group-item svg {\n  color: rgba(250, 252, 255, .55) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-item:hover,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-group-item:hover {\n  background: rgba(255, 255, 255, .07) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-item.active,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-more.is-on {\n  background: rgba(22, 104, 220, .2) !important;\n  color: #1668DC !important;\n  box-shadow: none !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-item.active svg,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-more.is-on svg {\n  color: #1668DC !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-theme-toggle.is-dark {\n  background: rgba(22, 104, 220, .2) !important;\n  color: #1668DC !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-theme-toggle.is-dark svg {\n  color: #1668DC !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-group-title,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-group-unread,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-bottom .dingtalk-rail-item {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-group-item svg,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-item svg {\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-badge {\n  box-shadow: 0 0 0 2px var(--dt-surface-0) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-resizer:hover,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-rail-resizer.dragging,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-resizer:hover,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-resizer.dragging {\n  background: rgba(22, 104, 220, .35) !important;\n}\n\n/* 外观切换菜单 */\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-theme-menu {\n  background: var(--dt-surface-3) !important;\n  border-color: var(--dt-divider) !important;\n  box-shadow: 0 14px 36px rgba(0, 0, 0, .48) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-theme-menu-title,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-theme-menu button {\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-theme-menu button:hover {\n  background: rgba(255, 255, 255, .08) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-theme-menu button.is-active {\n  background: rgba(22, 104, 220, .2) !important;\n  color: #1668DC !important;\n}\n\n/* 会话列表 */\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-panel {\n  background: var(--dt-surface-2) !important;\n  border-right-color: var(--dt-divider) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-search form {\n  background: var(--dt-surface-4) !important;\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-search form:focus-within {\n  background: var(--dt-surface-3) !important;\n  box-shadow: inset 0 0 0 1px rgba(22, 104, 220, .65) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-search input,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-search form > input[type=\"search\"] {\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-search input::placeholder {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-add,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chip-icon {\n  background: var(--dt-surface-4) !important;\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-add:hover,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chip-icon:hover {\n  background: #3F4143 !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-chips {\n  background: var(--dt-surface-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chip {\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chip.active {\n  background: var(--dt-surface-4) !important;\n  color: var(--dt-text) !important;\n  box-shadow: 0 1px 3px rgba(0, 0, 0, .35) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-nav {\n  background: var(--dt-surface-3) !important;\n  border-color: var(--dt-divider) !important;\n  box-shadow: 0 10px 28px rgba(0, 0, 0, .42) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-nav a {\n  background: var(--dt-surface-2) !important;\n  border-color: var(--dt-divider) !important;\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-nav a:hover {\n  background: var(--dt-hover) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-nav a.active {\n  background: rgba(22, 104, 220, .2) !important;\n  border-color: rgba(22, 104, 220, .45) !important;\n  color: #1668DC !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv {\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv:hover {\n  background: var(--dt-hover) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv.active {\n  background: #3D7ACC !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv-name {\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv-msg,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv-time {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv.active .dingtalk-conv-name,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv.active .dingtalk-conv-msg,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv.active .dingtalk-conv-time {\n  color: #FFFFFF !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv-tag {\n  background: rgba(22, 104, 220, .2) !important;\n  border-color: rgba(22, 104, 220, .45) !important;\n  color: #80B7FF !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv.active .dingtalk-conv-tag {\n  background: rgba(255, 255, 255, .13) !important;\n  border-color: rgba(255, 255, 255, .35) !important;\n  color: #FFFFFF !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv-avatar.is-group,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-conv-avatar.is-grid-mask {\n  background: var(--dt-surface-4) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-status {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-list-body::-webkit-scrollbar-thumb,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-body::-webkit-scrollbar-thumb {\n  background: #3F4143 !important;\n}\n\n/* 聊天区与消息气泡 */\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-panel {\n  background: var(--dt-surface-1) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-header {\n  background: var(--dt-surface-2) !important;\n  border-bottom-color: var(--dt-divider) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-title {\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-sub,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-count {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-chip {\n  background: rgba(22, 104, 220, .2) !important;\n  border-color: rgba(22, 104, 220, .45) !important;\n  color: #80B7FF !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-icon-btn {\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-icon-btn:hover {\n  background: rgba(255, 255, 255, .08) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-topic-bookmark.is-bookmarked {\n  background: rgba(22, 104, 220, .2) !important;\n  color: #80B7FF !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-body {\n  background-color: var(--dt-surface-1) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-name,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-meta,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-time-sep {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-reply-reference {\n  color: var(--dt-text-2) !important;\n  background: rgba(22, 104, 220, .14) !important;\n  border-left-color: #1668DC !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-reply-reference:hover {\n  background: rgba(22, 104, 220, .22) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-reply-reference-label { color: #80B7FF !important; }\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-reply-reference-preview { color: var(--dt-text-3) !important; }\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-bubble {\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-other .dingtalk-msg-bubble {\n  background: #303031 !important;\n  box-shadow: none !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-me .dingtalk-msg-bubble {\n  background: #093159 !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-other .dingtalk-msg-bubble::before {\n  border-right-color: #303031 !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-me .dingtalk-msg-bubble::before {\n  border-left-color: #093159 !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-bubble pre {\n  background: rgba(255, 255, 255, .07) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-bubble blockquote {\n  background: rgba(22, 104, 220, .12) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-bubble a {\n  color: #80B7FF !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-tool {\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-tool:hover,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-tool.liked,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-tool.bookmarked {\n  color: #1668DC !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-msg-tools {\n  background: var(--dt-surface-3) !important;\n  border-color: var(--dt-divider) !important;\n  box-shadow: 0 4px 14px rgba(0, 0, 0, .35) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-empty,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-error,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-loading {\n  color: var(--dt-text-3) !important;\n}\n\n/* 置顶消息、水印与回复输入区 */\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-pinned-banner {\n  background: #19191A !important;\n  border-color: #295794 !important;\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-pinned-content b {\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-pinned-close {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-watermark-panel {\n  background: var(--dt-surface-3) !important;\n  border-color: var(--dt-divider) !important;\n  color: var(--dt-text) !important;\n  box-shadow: 0 14px 36px rgba(0, 0, 0, .5) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-watermark-head strong,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-watermark-field > span {\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-watermark-close:hover {\n  background: rgba(255, 255, 255, .08) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-watermark-text {\n  background: var(--dt-surface-4) !important;\n  border-color: var(--dt-divider) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-watermark-hint,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-watermark-close,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-watermark-actions button {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-watermark-actions button {\n  background: var(--dt-surface-4) !important;\n  border-color: var(--dt-divider) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-watermark-actions .dingtalk-watermark-save {\n  background: #1668DC !important;\n  border-color: #1668DC !important;\n  color: #FFFFFF !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-composer {\n  background: var(--dt-surface-1) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-composer-card {\n  background: var(--dt-surface-2) !important;\n  border-color: var(--dt-divider) !important;\n  box-shadow: none !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-composer-card:hover {\n  border-color: rgba(22, 104, 220, .55) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark textarea.dingtalk-chat-compose,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-chat-compose {\n  color: var(--dt-text) !important;\n  caret-color: #1668DC;\n}\nhtml.dingtalk-im-theme.dingtalk-dark textarea.dingtalk-chat-compose::placeholder {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-compose-status {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-reply-target {\n  background: rgba(255, 255, 255, .05) !important;\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-send-btn:not(:disabled) {\n  color: #1668DC !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-send-btn:not(:disabled):hover {\n  background: rgba(22, 104, 220, .14) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-composer-tools .hint {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-dialog-card {\n  background: var(--dt-surface-3) !important;\n  border-color: var(--dt-divider) !important;\n  color: var(--dt-text) !important;\n  box-shadow: 0 14px 36px rgba(0, 0, 0, .5) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-dialog-close:hover {\n  background: rgba(255, 255, 255, .08) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-dialog-close,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-status,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-dialog-actions button {\n  color: var(--dt-text-3) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-status.error { color: #FF6B73 !important; }\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-status.busy { color: #1668DC !important; }\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-status.success { color: #21C978 !important; }\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-input,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-dialog-actions button {\n  background: var(--dt-surface-4) !important;\n  border-color: var(--dt-divider) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-edit-dialog-actions .dingtalk-edit-save {\n  background: #1668DC !important;\n  border-color: #1668DC !important;\n  color: #FFFFFF !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-mode-fab {\n  background: #1668DC !important;\n  box-shadow: 0 5px 18px rgba(22, 104, 220, .32) !important;\n}\n\n/* 群成员栏 */\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-member-panel {\n  background: var(--dt-surface-2) !important;\n  border-left-color: var(--dt-divider) !important;\n  color: var(--dt-text) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-member-header {\n  border-bottom-color: var(--dt-divider) !important;\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-member-actions,\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-member-name {\n  color: var(--dt-text-2) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark .dingtalk-member-role {\n  background: var(--dt-surface-4) !important;\n  color: var(--dt-text-3) !important;\n}\n\nhtml.dingtalk-im-theme.dingtalk-dark #d-splash {\n  background: var(--dt-surface-0) !important;\n}\nhtml.dingtalk-im-theme.dingtalk-dark #d-splash .dots {\n  background-color: #1668DC !important;\n}\n";

/* 主体逻辑：依赖 pure.js 中的纯函数与 build.mjs 注入的 THEME_CSS 常量。
 * 本文件不单独运行——由 build.mjs 组装为 linuxdo-dingtalk.user.js。 */

/* ============================== 常量 ============================== */

  const STYLE_ID = "linuxdo-dingtalk-theme";
  const FAVICON_ID = "dingtalk-favicon";
  const ROOT_CLASS = "dingtalk-im-theme";
  const LOCK_CLASS = "dingtalk-locked"; // 仅三栏路由挂载：隐藏原生主内容
  const VIEW_KEY = "linuxdo-dingtalk-view"; // "im" | "native"
  const LAST_READ_KEY = "linuxdo-dingtalk-last-read";
  const LAST_READ_MAX_TOPICS = 200;

  const RAIL_WIDTH = 54; // 钉钉 7.x 窄图标导航栏
  const NAV2_WIDTH = 240; // 展开栏（原生侧栏原样搬入，默认收起）
  const LIST_WIDTH = 256; // 会话列表
  const MEMBER_WIDTH = 192; // 群成员栏
  const WATERMARK_ENABLED_KEY = "linuxdo-dingtalk-watermark-enabled";
  const WATERMARK_TEXT_KEY = "linuxdo-dingtalk-watermark-text";
  const DEFAULT_WATERMARK_TEXT = "linux.do · 内部资料";
  const WATERMARK_MAX_LENGTH = 48;
  const WATERMARK_TILE_WIDTH = 300;
  const WATERMARK_TILE_HEIGHT = 160;
  const AVATAR_SOURCE_SIZE = 96;
  const THEME_MODE_KEY = "linuxdo-dingtalk-theme-mode";
  const THEME_MODE_VALUES = Object.freeze(["light", "dark", "system"]);
  const DEFAULT_THEME_MODE = "light";
  const IMAGE_VIEWER_DEFAULT_SCALE = 1;
  const IMAGE_VIEWER_MIN_SCALE = 0.25;
  const IMAGE_VIEWER_MAX_SCALE = 5;
  const IMAGE_VIEWER_WHEEL_SENSITIVITY = 0.0015;
  const IMAGE_VIEWER_LINE_HEIGHT_PX = 16;
  const IMAGE_VIEWER_PERCENT_MULTIPLIER = 100;
  const WHEEL_DELTA_LINE_MODE = 1;
  const WHEEL_DELTA_PAGE_MODE = 2;
  const COMPOSER_READY_TIMEOUT_MS = 5000;
  const COMPOSER_SUBMIT_TIMEOUT_MS = 20000;
  const COMPOSER_INPUT_SETTLE_MS = 80;
  const COMPOSER_POLL_INTERVAL_MS = 50;
  const COMPOSER_STATUS_DURATION_MS = 3200;
  const POST_SYNC_RETRY_DELAYS_MS = [0, 240, 900];
  const POST_SYNC_BATCH_SIZE = 20;
  const REPLY_PREVIEW_LENGTH = 72;
  const REPLY_HIGHLIGHT_DURATION_MS = 1800;
  const UPLOAD_ENDPOINTS = ["/uploads.json", "/uploads"];
  const POST_ENDPOINTS = ["/posts.json", "/posts"];
  const RETRYABLE_ENDPOINT_STATUS = new Set([404, 405, 415]);
  const COMPOSER_ERROR_PREVIEW_LENGTH = 240;
  const NATIVE_COMPOSER_TEXTAREA = "#reply-control textarea.d-editor-input, #reply-control textarea";
  const NATIVE_COMPOSER_SUBMIT = [
    "#reply-control .save-or-cancel button.create",
    "#reply-control .save-or-cancel button.btn-primary",
    "#reply-control button.create.btn-primary"
  ].join(", ");
  const NATIVE_COMPOSER_ERROR = [
    "#reply-control .alert-error",
    "#reply-control .alert.alert-error",
    "#reply-control .composer-error",
    "#reply-control .validation-error",
    "#reply-control .popup-tip.bad",
    "#reply-control [role='alert']"
  ].join(", ");

  /* ============================== 内联 SVG 图标 ============================== */

  const ICONS = {
    msg: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4.2 3.2A.8.8 0 0 1 4.5 18.6V6.5Z" stroke="currentColor" stroke-width="1.7"/></svg>`,
    doc: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M7 4.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V6A1.5 1.5 0 0 1 7 4.5Z" stroke="currentColor" stroke-width="1.7"/><path d="M14 4.5V9h4.5" stroke="currentColor" stroke-width="1.7"/></svg>`,
    work: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="7" height="7" rx="1.4" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="4" width="7" height="7" rx="1.4" stroke="currentColor" stroke-width="1.7"/><rect x="4" y="13" width="7" height="7" rx="1.4" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="13" width="7" height="7" rx="1.4" stroke="currentColor" stroke-width="1.7"/></svg>`,
    book: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="5" y="4" width="14" height="16" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M9 9h6M9 13h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
    meet: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4.5 8.5A2.5 2.5 0 0 1 7 6h6.5A2.5 2.5 0 0 1 16 8.5v7A2.5 2.5 0 0 1 13.5 18H7A2.5 2.5 0 0 1 4.5 15.5v-7Z" stroke="currentColor" stroke-width="1.7"/><path d="M16 10.2l4-2.2v8l-4-2.2" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`,
    disk: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4 8.5L12 4l8 4.5v7L12 20 4 15.5v-7Z" stroke="currentColor" stroke-width="1.7"/><path d="M12 20v-7.5M4 8.5l8 4 8-4" stroke="currentColor" stroke-width="1.7"/></svg>`,
    cal: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="4.5" y="5.5" width="15" height="14" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M8 4v3M16 4v3M4.5 10h15" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
    todo: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="5" y="4" width="14" height="16" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M8 9h8M8 13h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
    ding: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 4v3M8 8a4 4 0 1 1 8 0c0 3-4 4.5-4 7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="18.5" r="1.3" fill="currentColor"/></svg>`,
    proj: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M5 8h14v10.5A1.5 1.5 0 0 1 17.5 20h-11A1.5 1.5 0 0 1 5 18.5V8Z" stroke="currentColor" stroke-width="1.7"/><path d="M9 8V6.5A1.5 1.5 0 0 1 10.5 5h3A1.5 1.5 0 0 1 15 6.5V8" stroke="currentColor" stroke-width="1.7"/></svg>`,
    mail: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="4" y="6" width="16" height="12" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M5 8l7 5 7-5" stroke="currentColor" stroke-width="1.7"/></svg>`,
    apps: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><circle cx="7" cy="7" r="2.1" stroke="currentColor" stroke-width="1.7"/><circle cx="17" cy="7" r="2.1" stroke="currentColor" stroke-width="1.7"/><circle cx="7" cy="17" r="2.1" stroke="currentColor" stroke-width="1.7"/><circle cx="17" cy="17" r="2.1" stroke="currentColor" stroke-width="1.7"/></svg>`,
    build: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M7 19V9l5-4 5 4v10" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M10 19v-5h4v5" stroke="currentColor" stroke-width="1.7"/></svg>`,
    more: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><circle cx="6" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18" cy="12" r="1.4" fill="currentColor"/></svg>`,
    clock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.7"/><path d="M12 8v4l3 2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
    grid: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="5" y="5" width="6" height="6" rx="1" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="5" width="6" height="6" rx="1" stroke="currentColor" stroke-width="1.7"/><rect x="5" y="13" width="6" height="6" rx="1" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="13" width="6" height="6" rx="1" stroke="currentColor" stroke-width="1.7"/></svg>`,
    spark: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 3l1.6 5.2L19 10l-5.4 1.8L12 17l-1.6-5.2L5 10l5.4-1.8L12 3Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
    phone: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M7 4.5h3.2l1 3.2-2 1.4a11 11 0 0 0 5.7 5.7l1.4-2 3.2 1V17a2 2 0 0 1-2.2 2A15 15 0 0 1 5 6.7 2 2 0 0 1 7 4.5Z" stroke="currentColor" stroke-width="1.6"/></svg>`,
    plus: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 6v12M6 12h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    mute: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M10 8H7v8h3l5 3V5l-5 3Z" stroke="currentColor" stroke-width="1.6"/><path d="M18 9l3 3-3 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    bell: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M6 16h12l-1.2-2.2a6.5 6.5 0 0 1-.8-3.3V9a4 4 0 1 0-8 0v1.5c0 1.16-.28 2.3-.8 3.3L6 16Z" stroke="currentColor" stroke-width="1.6"/><path d="M10 18a2 2 0 0 0 4 0" stroke="currentColor" stroke-width="1.6"/></svg>`,
    users: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="9" r="3" stroke="currentColor" stroke-width="1.6"/><path d="M4.5 18a4.5 4.5 0 0 1 9 0" stroke="currentColor" stroke-width="1.6"/><circle cx="16.5" cy="9.5" r="2.3" stroke="currentColor" stroke-width="1.6"/><path d="M15 18c.4-1.6 1.6-2.8 3.4-3.2" stroke="currentColor" stroke-width="1.6"/></svg>`,
    win: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="5" y="6" width="14" height="12" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M5 10h14" stroke="currentColor" stroke-width="1.6"/></svg>`,
    gear: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/><path d="M12 4.5v2M12 17.5v2M4.5 12h2M17.5 12h2M6.4 6.4l1.4 1.4M16.2 16.2l1.4 1.4M17.6 6.4l-1.4 1.4M7.8 16.2l-1.4 1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    emoji: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.6"/><path d="M8.5 14.2c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/></svg>`,
    like: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M8 11V20H6a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h2Zm0 0 3.2-6.2A2 2 0 0 1 13 3.6V8h5.2a2 2 0 0 1 1.96 2.4l-1.2 6A2 2 0 0 1 17 18h-9" stroke="currentColor" stroke-width="1.6"/></svg>`,
    cut: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="7" cy="17" r="2.2" stroke="currentColor" stroke-width="1.6"/><circle cx="17" cy="17" r="2.2" stroke="currentColor" stroke-width="1.6"/><path d="M8.8 15.4L16 5M15.2 15.4L8 5" stroke="currentColor" stroke-width="1.6"/></svg>`,
    folder: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M4 8h6l2 2h8v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z" stroke="currentColor" stroke-width="1.6"/></svg>`,
    pic: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="4" y="5" width="16" height="14" rx="2" stroke="currentColor" stroke-width="1.6"/><circle cx="9" cy="10" r="1.4" stroke="currentColor" stroke-width="1.4"/><path d="M5 16l4.5-4 3 3 2-2L19 16" stroke="currentColor" stroke-width="1.6"/></svg>`,
    collect: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 5l1.7 4.4H18l-3.5 2.7 1.3 4.4L12 14.6 8.2 16.5l1.3-4.4L6 9.4h4.3L12 5Z" stroke="currentColor" stroke-width="1.6"/></svg>`,
    file: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M7 4h7l4 4v12H7V4Z" stroke="currentColor" stroke-width="1.6"/><path d="M14 4v4h4" stroke="currentColor" stroke-width="1.6"/></svg>`,
    bolt: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M13 3L6 14h6l-1 7 7-11h-6l1-7Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
    cam: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="7" width="12" height="10" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M15.5 10.5l5-2.5v8l-5-2.5" stroke="currentColor" stroke-width="1.6"/></svg>`,
    redpack: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="6" y="4" width="12" height="16" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M6 9h12" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="9" r="1.6" fill="currentColor"/></svg>`,
    dots: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/></svg>`,
    expand: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M14 6h4v4M10 18H6v-4M18 6l-5 5M6 18l5-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    search: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    refresh: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M20 12a8 8 0 1 1-2.3-5.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M20 4v5h-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    external: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M14 5h5v5M19 5l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M11 7H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-4" stroke="currentColor" stroke-width="1.6"/></svg>`,
    reply: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M9 14L4 9l5-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10a6 6 0 0 1 0 12h-3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    edit: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M5 16.8V19h2.2L18.4 7.8l-2.2-2.2L5 16.8Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="m14.8 7 2.2 2.2" stroke="currentColor" stroke-width="1.6"/><path d="M12.5 19H19" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    bookmark: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M7 5.5A1.5 1.5 0 0 1 8.5 4h7A1.5 1.5 0 0 1 17 5.5V20l-5-3.2L7 20V5.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
    menu: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M7 12h10M10 17h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    chevronDown: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    chevronUp: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M6 15l6-6 6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    compose: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M4 17.5V20h2.5L18 8.5 15.5 6 4 17.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M13.8 7.7l2.5 2.5" stroke="currentColor" stroke-width="1.6"/></svg>`,
    filter: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M4 6h16M4 12h11M4 18h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    disguise: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="16" height="16" rx="4" stroke="currentColor" stroke-width="1.6"/><path d="M8 14c1.2 1.4 2.5 2 4 2s2.8-.6 4-2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/></svg>`,
    aitable: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="4" y="4.5" width="16" height="15" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M4 9.5h16M9.6 9.5v10M15.4 9.5v10" stroke="currentColor" stroke-width="1.7"/></svg>`,
    aimic: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="9" y="3.5" width="6" height="11" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
    monitor: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="12" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M9 20.5h6M12 17v3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    at: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="1.6"/><path d="M15.2 8.8v4.4a2.4 2.4 0 0 0 4.8 0V12a8 8 0 1 0-3.4 6.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    moon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 15.4A8.2 8.2 0 0 1 8.6 4a8.2 8.2 0 1 0 11.4 11.4Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    sun: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="3.5" stroke="currentColor" stroke-width="1.7"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M18 6l-1.4 1.4M7.4 16.6L6 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,
    monitorSmall: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="5" width="17" height="12" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M9 20.5h6M12 17v3.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`
  };
  ICONS.chat = ICONS.msg;
  ICONS.list = ICONS.msg;
  ICONS.calendar = ICONS.cal;
  ICONS.worktable = ICONS.work;
  ICONS.cloud = ICONS.doc;
  ICONS.wiki = ICONS.doc;
  ICONS.task = ICONS.todo;
  ICONS.contacts = ICONS.book;
  ICONS.project = ICONS.proj;
  ICONS.watermark = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M5 18.5h14M8 16l4-10 4 10M9.4 12.5h5.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M17.5 5.5l1 1 2-2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const FAVICON_URI = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PGRlZnM+PGxpbmVhckdyYWRpZW50IGlkPSJhIiB4MT0iOCIgeTE9IjQiIHgyPSI1NiIgeTI9IjYwIiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PHN0b3Agc3RvcC1jb2xvcj0iIzE2NzdGRiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzA5NThEOSIvPjwvbGluZWFyR3JhZGllbnQ+PC9kZWZzPjxyZWN0IHdpZHRoPSI2NCIgaGVpZ2h0PSI2NCIgcng9IjE0IiBmaWxsPSJ1cmwoI2EpIi8+PHBhdGggZmlsbD0iI2ZmZiIgZD0iTTM2IDEwIDE4IDM2aDExbC0zIDE4IDIwLTI4SDM0bDQtMTZ6Ii8+PC9zdmc+";

  /* ============================== 工具函数 ============================== */

  /** 优先用户显示名（name），再退回 username */
  function userDisplayName(user, fallback) {
    const name = user && String(user.name || "").trim();
    if (name) return name;
    const uname = user && String(user.username || "").trim();
    if (uname) return uname;
    return String(fallback || "?").trim() || "?";
  }

  function userCardIdentity(user) {
    const username = String(user?.username || "").trim();
    if (!username) return null;
    const label = `查看 ${userDisplayName(user, username)} 的资料`;
    return Object.freeze({ username, label });
  }

  function userCardAttributes(user) {
    const identity = userCardIdentity(user);
    if (!identity) return "";
    return ` data-user-card="${escapeHtml(identity.username)}" role="button" tabindex="0"` +
      ` aria-label="${escapeHtml(identity.label)}" title="${escapeHtml(identity.label)}"`;
  }

  /* ---------- 会话伪装头像（圆角矩形单字） ---------- */
  const MASK_AVATAR_KEY = "linuxdo-dingtalk-mask-avatar"; // "1" = 开

  function isMaskAvatar() {
    try { return localStorage.getItem(MASK_AVATAR_KEY) === "1"; } catch { return false; }
  }

  function setMaskAvatar(on) {
    try { localStorage.setItem(MASK_AVATAR_KEY, on ? "1" : "0"); } catch { /* ignore */ }
    const panel = document.querySelector(".dingtalk-list-panel");
    ensureMaskAvatarToggle(panel);
    // 列表若还没数据，先别空转；有数据则立刻重绘头像
    if (listState.topics && listState.topics.length) {
      renderListRows();
    } else if (panel) {
      // 兜底：按当前路由拉一次列表再绘
      loadList(listState.apiPath || listApiForPath(location.pathname, location.search), true);
    }
  }

  const SURNAMES = [
    "赵","钱","孙","李","周","吴","郑","王","冯","陈","褚","卫","蒋","沈","韩","杨","朱","秦","尤","许",
    "何","吕","施","张","孔","曹","严","华","金","魏","陶","姜","戚","谢","邹","喻","柏","水","窦","章",
    "云","苏","潘","葛","奚","范","彭","郎","鲁","韦","昌","马","苗","凤","花","方","俞","任","袁","柳",
    "酆","鲍","史","唐","费","廉","岑","薛","雷","贺","倪","汤","滕","殷","罗","毕","郝","邬","安","常",
    "乐","于","时","傅","皮","卞","齐","康","伍","余","元","卜","顾","孟","平","黄","和","穆","萧","尹"
  ];

  function surnameForTopic(topic) {
    const idx = Math.abs(Number(topic.id) || 0) % SURNAMES.length;
    return SURNAMES[idx];
  }

  /**
   * 伪装头像：圆角矩形 + 百家姓单字
   * @returns {{ html: string, bg: string, className: string, styleExtra: string }}
   */
  function disguiseAvatarForTopic(topic) {
    const ch = surnameForTopic(topic);
    const color = avatarColor(ch + String(topic.id || 0));
    return {
      html: `<span class="dingtalk-avatar-text" data-len="1">${escapeHtml(ch)}</span>`,
      bg: color,
      className: "is-text-avatar is-solid",
      styleExtra: "color:#fff;"
    };
  }

  /** 隐私模式下随机一半话题使用九宫格姓氏头像 */
  function isGridMaskTopic(topic) {
    return isMaskAvatar() && (Math.abs(Number(topic.id) || 0) % 2 === 0);
  }

  const MASK_GRID_BLUES = [
    "#0958D9", "#1677FF", "#4096FF", "#69B1FF", "#91CAFF",
    "#5B8FFF", "#6BA0FF", "#7CB1FF", "#8DC2FF"
  ];

  function disguiseGridAvatar(topic) {
    const cells = [];
    const seed = Math.abs(Number(topic.id) || 0);
    for (let i = 0; i < 9; i++) {
      const ch = SURNAMES[(seed + i * 17) % SURNAMES.length];
      const color = MASK_GRID_BLUES[(seed + i) % MASK_GRID_BLUES.length];
      cells.push(`<span style="background:${color}">${escapeHtml(ch)}</span>`);
    }
    return `<span class="dingtalk-conv-avatar is-grid-mask" style="background:transparent">${cells.join("")}</span>`;
  }

  function ensureMaskAvatarToggle(panel) {
    if (!panel) return;
    const actions = panel.querySelector(".dingtalk-list-actions");
    if (!actions) return;
    let btn = actions.querySelector(".dingtalk-mask-avatar-toggle");
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dingtalk-icon-btn dingtalk-mask-avatar-toggle";
      btn.innerHTML = ICONS.disguise;
      actions.insertBefore(btn, actions.firstChild);
    }
    // 直接绑在按钮上，避免旧面板 linkBound 已占用导致点不到
    if (btn.dataset.bound !== "1") {
      btn.dataset.bound = "1";
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
        setMaskAvatar(!isMaskAvatar());
      });
    }
    const on = isMaskAvatar();
    btn.title = on ? "伪装头像：开（点击恢复真实头像）" : "伪装头像：关（点击开启）";
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("is-on", on);
  }

  function fullAvatarUrl(template) {
    if (!template) return "";
    const url = template.replace("{size}", String(AVATAR_SOURCE_SIZE));
    if (/^(?:data:|blob:|https?:)/i.test(url)) return url;
    return new URL(url, location.origin).href;
  }

  const API_TIMEOUT_MS = 15000; // 弱网兜底：只作用于 JSON 只读请求；上传/发帖走原生 fetch 不受限

  // 与站点自身 AJAX 完全同形：linux.do 风控对「裸 JSON」请求直接回 403
  function apiHeaders(extra) {
    return {
      Accept: "application/json",
      "X-Requested-With": "XMLHttpRequest",
      "Discourse-Present": "true",
      ...extra
    };
  }

  async function api(path, options = {}) {
    const { timeoutMs = API_TIMEOUT_MS, signal, headers, ...rest } = options;
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = signal ? null : new AbortController();
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      try {
        const resp = await fetch(path, {
          headers: apiHeaders(headers),
          credentials: "same-origin",
          ...rest,
          signal: signal || (controller && controller.signal)
        });
        if (!resp.ok) throw Object.assign(new Error(`HTTP ${resp.status}`), { httpStatus: resp.status });
        return await resp.json();
      } catch (error) {
        // 超时与网络错误重试一次；HTTP 状态错误不重试（404/403 重拉无意义）
        const aborted = !signal && error?.name === "AbortError";
        if (aborted) error = new Error(`请求超时（约 ${Math.round(timeoutMs / 1000)} 秒）`);
        const retriable = !signal && attempt === 0 && (aborted || error instanceof TypeError);
        if (!retriable) throw error;
        lastError = error;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    throw lastError;
  }

  let cachedUsername = null;
  let cachedUserId = null;

  function extractUsernameFromHref(href) {
    if (!href) return null;
    try {
      const path = new URL(href, location.origin).pathname;
      const match = path.match(/^\/u\/([^/?#]+)/i);
      return match ? decodeURIComponent(match[1]) : null;
    } catch {
      return null;
    }
  }

  function parseUserCard(value) {
    const raw = String(value ?? "").trim();
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : { username: raw };
    } catch {
      return { username: raw };
    }
  }

  function usernameFromElement(element) {
    if (!element) return null;
    const fromHref = extractUsernameFromHref(element.getAttribute("href") || "");
    if (fromHref) return fromHref;
    const card = parseUserCard(element.getAttribute("data-user-card"));
    const name = card?.username || card?.user?.username ||
      element.getAttribute("data-username") || element.getAttribute("data-user-name");
    return name ? String(name).trim() : null;
  }

  function userIdFromElement(element) {
    if (!element) return "";
    for (const attr of ["data-user-id", "data-user-id-value", "data-id"]) {
      const value = normalizeUserId(element.getAttribute(attr));
      if (value) return value;
    }
    return "";
  }

  function preloadedCurrentUser() {
    try {
      const element = document.getElementById("data-preloaded");
      const raw = element?.getAttribute("data-preloaded") || element?.textContent;
      if (!raw) return null;
      const data = JSON.parse(raw);
      const candidates = [data.currentUser, data.current_user];
      for (const key of Object.keys(data || {})) {
        if (/current.?user/i.test(key)) candidates.push(data[key]);
      }
      for (const candidate of candidates) {
        const record = typeof candidate === "string" ? parseUserCard(candidate) : candidate;
        if (record?.username || record?.user?.username || record?.id) return record;
      }
    } catch { /* 页面尚未完成预加载时稍后重试 */ }
    return null;
  }

  function rememberCurrentUser(record) {
    const username = record?.username || record?.user?.username;
    const id = record?.id ?? record?.user?.id;
    if (username) cachedUsername = String(username).trim();
    if (id != null && String(id).trim()) cachedUserId = normalizeUserId(id);
  }

  function getCurrentUserIdentity() {
    if (cachedUsername || cachedUserId) return { username: cachedUsername, id: cachedUserId };
    const selectors = [
      "#current-user",
      ".header-dropdown-toggle.current-user",
      ".current-user",
      "button.icon.btn-flat[data-user-card]"
    ];
    for (const selector of selectors) {
      const root = document.querySelector(selector);
      if (!root) continue;
      const elements = [root, ...root.querySelectorAll("a[href*='/u/'], [data-user-card], [data-username]")];
      let found = false;
      for (const element of elements) {
        const username = usernameFromElement(element);
        const id = userIdFromElement(element);
        if (username || id) {
          rememberCurrentUser({ username, id });
          found = true;
        }
      }
      if (found) return { username: cachedUsername, id: cachedUserId };
    }
    const image = document.querySelector("#current-user img[alt], .current-user img[alt]");
    if (image?.alt && !/avatar|头像/i.test(image.alt)) {
      rememberCurrentUser({ username: image.alt.trim() });
      return { username: cachedUsername, id: cachedUserId };
    }
    const preloaded = preloadedCurrentUser();
    if (preloaded) {
      rememberCurrentUser(preloaded);
      return { username: cachedUsername, id: cachedUserId };
    }
    try {
      const owner = window.Discourse?.__container__ ||
        document.querySelector(".ember-application")?.__ember_meta__?.owner;
      const user = owner?.lookup?.("service:current-user") || window.Discourse?.User?.current?.();
      const record = { username: user?.username || user?.get?.("username"), id: user?.id || user?.get?.("id") };
      if (record.username || record.id) rememberCurrentUser(record);
    } catch { /* Ember 尚未就绪时由下一次调用重试 */ }
    return { username: cachedUsername, id: cachedUserId };
  }

  function getCurrentUsername() {
    return getCurrentUserIdentity().username;
  }

  function postUsername(post) {
    return post?.username || post?.user?.username || post?.author?.username || "";
  }

  function postUserId(post) {
    return post?.user_id ?? post?.author_id ?? post?.user?.id ?? post?.author?.id ?? "";
  }

  function isMyPost(post, myName) {
    if (!post) return false;
    if (booleanFlag(post.yours) || booleanFlag(post.mine) || booleanFlag(post.is_my_post)) return true;
    const identity = getCurrentUserIdentity();
    const myId = normalizeUserId(identity.id);
    const postId = normalizeUserId(postUserId(post));
    if (myId && postId && myId === postId) return true;
    const me = normalizeUsername(myName || identity.username);
    const author = normalizeUsername(postUsername(post));
    return Boolean(me && author && me === author);
  }

  function readLastReadMap() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LAST_READ_KEY) || "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function getRememberedPost(topicId) {
    const n = Number(readLastReadMap()[topicId]) || 0;
    return n > 0 ? n : 0;
  }

  function rememberedPostForTopic(topic) {
    if (!topic) return 0;
    return getRememberedPost(topic.id) || Number(topic.last_read_post_number) || 0;
  }

  function isHomePath(pathname) {
    return pathname === "/" ||
      /^\/(latest|new|unread|unseen|top|categories|hot|posted|read|bookmarks)\b/.test(pathname) ||
      /^\/c\//.test(pathname) || /^\/tag\//.test(pathname);
  }

  const LIST_API_BY_PATH = Object.freeze({
    "/": "/latest.json",
    "/latest": "/latest.json",
    "/new": "/new.json",
    "/unread": "/unseen.json",
    "/unseen": "/unseen.json",
    "/top": "/top.json",
    "/hot": "/hot.json",
    "/posted": "/posted.json",
    "/read": "/read.json",
    "/bookmarks": "/bookmarks.json",
    // 类别索引本身没有 topic_list，继续展示最新话题。
    "/categories": "/latest.json"
  });

  function scopedListApiForPath(pathname) {
    if (!/^\/(?:c|tag)\/[^/]+/.test(pathname)) return "";
    return pathname.endsWith(".json") ? pathname : `${pathname}.json`;
  }

  function listApiForPath(pathname, search = "") {
    const normalized = String(pathname || "/").replace(/\/+$/, "") || "/";
    const apiPath = LIST_API_BY_PATH[normalized] || scopedListApiForPath(normalized) || "/latest.json";
    const query = String(search || "");
    return `${apiPath}${query.startsWith("?") ? query : ""}`;
  }

  /* ============================== 基础设施 ============================== */

  function injectStyle() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    // 始终刷新，避免旧版 CSS（挡住回复按钮）残留
    style.textContent = THEME_CSS;
  }

  let faviconObserver = null;
  let faviconApplying = false;

  function makeFavicon() {
    const head = document.head;
    if (!head || faviconApplying) return;
    faviconApplying = true;
    try {
      const href = FAVICON_URI;
      // 覆盖所有常见 icon 链（含 shortcut / apple-touch），避免未选中标签仍用站点原图
      const icons = head.querySelectorAll(
        "link[rel='icon'], link[rel='shortcut icon'], link[rel~='icon'], link[rel='apple-touch-icon'], link[rel='apple-touch-icon-precomposed'], link[rel='mask-icon']"
      );
      for (const icon of icons) {
        if (icon.id && icon.id !== FAVICON_ID) icon.removeAttribute("id");
        if (icon.getAttribute("href") !== href) icon.setAttribute("href", href);
        if (icon.rel === "mask-icon") continue;
        if (icon.getAttribute("type") !== "image/x-icon") icon.setAttribute("type", "image/x-icon");
        if (!icon.getAttribute("sizes")) icon.setAttribute("sizes", "any");
      }

      let link = document.getElementById(FAVICON_ID);
      if (!link) {
        link = document.createElement("link");
        link.id = FAVICON_ID;
        link.rel = "icon";
        link.type = "image/x-icon";
        link.sizes = "any";
        link.setAttribute("href", href);
        head.appendChild(link);
      } else if (link.getAttribute("href") !== href) {
        link.setAttribute("href", href);
      }

      // 再补一条 shortcut icon，部分浏览器未聚焦标签时优先读它
      let shortcut = head.querySelector("link[data-dingtalk-shortcut='1']");
      if (!shortcut) {
        shortcut = document.createElement("link");
        shortcut.rel = "shortcut icon";
        shortcut.type = "image/x-icon";
        shortcut.dataset.dingtalkShortcut = "1";
        shortcut.setAttribute("href", href);
        head.insertBefore(shortcut, head.firstChild);
      } else if (shortcut.getAttribute("href") !== href) {
        shortcut.setAttribute("href", href);
      }

      if (!faviconObserver) {
        faviconObserver = new MutationObserver(() => {
          if (faviconApplying) return;
          // 站点 SPA / 主题脚本可能写回原 favicon
          makeFavicon();
        });
        faviconObserver.observe(head, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["href", "rel", "type", "sizes"]
        });
      }
    } finally {
      faviconApplying = false;
    }
  }

  function restyleSplash() {
    const splash = document.getElementById("d-splash");
    if (!splash) return;
    document.documentElement.style.setProperty(
      "--dt-splash-logo",
      `url("${FAVICON_URI}")`
    );
  }

  function getViewMode() {
    try {
      return localStorage.getItem(VIEW_KEY) === "native" ? "native" : "im";
    } catch {
      return "im";
    }
  }

  function setViewMode(mode) {
    try {
      localStorage.setItem(VIEW_KEY, mode);
    } catch { /* ignore */ }
  }

  /** 与仓库内其他外观脚本互斥避让 */
  function otherThemeActive() {
    return !!document.getElementById("linuxdo-idea-theme") ||
      document.documentElement.classList.contains("idea-ide-theme") ||
      !!document.getElementById("linuxdo-feishu-theme") ||
      document.documentElement.classList.contains("feishu-im-theme") ||
      !!document.getElementById("linuxdo-wecom-theme") ||
      document.documentElement.classList.contains("wecom-im-theme");
  }

  /* ============================== 颜色模式 ============================== */

  let colorSchemeObserver = null;
  let systemSchemeMedia = null;
  let applyingColorMode = false;
  let transientThemeMode = null;

  function normalizeThemeMode(mode) {
    return THEME_MODE_VALUES.includes(mode) ? mode : DEFAULT_THEME_MODE;
  }

  function getThemeMode() {
    if (transientThemeMode) return transientThemeMode;
    try {
      const saved = localStorage.getItem(THEME_MODE_KEY);
      if (saved) return normalizeThemeMode(saved);
      // 兼容早期测试版可能使用的布尔开关。
      const legacy = localStorage.getItem("linuxdo-dingtalk-dark-mode");
      if (legacy === "1" || legacy === "true") return "dark";
    } catch { /* localStorage 不可用时使用默认模式 */ }
    return DEFAULT_THEME_MODE;
  }

  function systemPrefersDark() {
    try {
      return !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    } catch {
      return false;
    }
  }

  function isDarkMode() {
    const mode = getThemeMode();
    return mode === "dark" || (mode === "system" && systemPrefersDark());
  }

  function setThemeMode(mode) {
    const normalized = normalizeThemeMode(mode);
    try {
      localStorage.setItem(THEME_MODE_KEY, normalized);
      transientThemeMode = null;
    } catch {
      // 私密浏览或禁用存储时仍保持本页选择，避免点击后立即跳回默认模式。
      transientThemeMode = normalized;
    }
    applySiteColorMode();
    syncThemeControls();
  }

  function applySchemeLinks(dark) {
    const darkMedia = dark ? "all" : "none";
    const lightMedia = dark ? "none" : "all";
    for (const link of document.querySelectorAll("link.dark-scheme, link[class*='dark-scheme']")) {
      if (link.media !== darkMedia) link.media = darkMedia;
      if (link.disabled !== !dark) link.disabled = !dark;
    }
    for (const link of document.querySelectorAll("link.light-scheme, link[class*='light-scheme']")) {
      if (link.media !== lightMedia) link.media = lightMedia;
      if (link.disabled !== dark) link.disabled = dark;
    }
  }

  function schemeLinksMatch(dark) {
    const darkMedia = dark ? "all" : "none";
    const lightMedia = dark ? "none" : "all";
    const darkLinks = document.querySelectorAll("link.dark-scheme, link[class*='dark-scheme']");
    const lightLinks = document.querySelectorAll("link.light-scheme, link[class*='light-scheme']");
    const darkReady = [...darkLinks].every((link) => link.media === darkMedia && link.disabled === !dark);
    const lightReady = [...lightLinks].every((link) => link.media === lightMedia && link.disabled === dark);
    return darkReady && lightReady;
  }

  function siteColorModeMatches(dark) {
    const scheme = dark ? "dark" : "light";
    const root = document.documentElement;
    const rootReady = root.style.colorScheme === scheme &&
      root.classList.contains("dingtalk-dark") === dark &&
      root.classList.contains("dark") === dark &&
      root.classList.contains("dark-scheme") === dark &&
      root.classList.contains("scheme-dark") === dark &&
      root.getAttribute("data-color-mode") === scheme;
    if (!rootReady || !schemeLinksMatch(dark)) return false;
    if (!document.body) return true;
    const body = document.body;
    return body.style.colorScheme === scheme &&
      body.classList.contains("dingtalk-dark") === dark &&
      body.classList.contains("dark") === dark &&
      body.classList.contains("dark-scheme") === dark &&
      body.classList.contains("scheme-dark") === dark &&
      body.getAttribute("data-color-mode") === scheme;
  }

  /** 同步站点 stylesheet、html/body 属性及钉钉自绘面板。 */
  function applySiteColorMode() {
    if (otherThemeActive()) return;
    const dark = isDarkMode();
    const root = document.documentElement;
    const scheme = dark ? "dark" : "light";
    applyingColorMode = true;
    try {
      if (root.style.colorScheme !== scheme) root.style.colorScheme = scheme;
      root.classList.toggle("dingtalk-dark", dark);
      root.classList.toggle("dark", dark);
      root.classList.toggle("dark-scheme", dark);
      root.classList.toggle("scheme-dark", dark);
      if (root.getAttribute("data-color-mode") !== scheme) root.setAttribute("data-color-mode", scheme);
      if (document.body) {
        if (document.body.style.colorScheme !== scheme) document.body.style.colorScheme = scheme;
        document.body.classList.toggle("dingtalk-dark", dark);
        document.body.classList.toggle("dark", dark);
        document.body.classList.toggle("dark-scheme", dark);
        document.body.classList.toggle("scheme-dark", dark);
        if (document.body.getAttribute("data-color-mode") !== scheme) {
          document.body.setAttribute("data-color-mode", scheme);
        }
      }
      applySchemeLinks(dark);
    } finally {
      applyingColorMode = false;
    }
    ensureColorSchemeObserver();
    ensureSystemSchemeListener();
    syncThemeControls();
  }

  function ensureColorSchemeObserver() {
    if (colorSchemeObserver || typeof MutationObserver === "undefined") return;
    colorSchemeObserver = new MutationObserver(() => {
      const dark = isDarkMode();
      if (!applyingColorMode && !otherThemeActive() && !siteColorModeMatches(dark)) {
        applySiteColorMode();
      }
    });
    const observeSchemeRoot = () => {
      const root = document.head || document.documentElement;
      if (!root) return;
      colorSchemeObserver.disconnect();
      colorSchemeObserver.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["media", "disabled", "class", "href"]
      });
    };
    observeSchemeRoot();
    if (!document.head) document.addEventListener("DOMContentLoaded", observeSchemeRoot, { once: true });
  }

  function ensureSystemSchemeListener() {
    if (systemSchemeMedia || typeof window.matchMedia !== "function") return;
    systemSchemeMedia = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (getThemeMode() === "system" && !otherThemeActive()) applySiteColorMode();
    };
    if (typeof systemSchemeMedia.addEventListener === "function") {
      systemSchemeMedia.addEventListener("change", onChange);
    } else if (typeof systemSchemeMedia.addListener === "function") {
      systemSchemeMedia.addListener(onChange);
    }
  }

  /* ============================== 最左图标 rail ============================== */

  const NAV2_KEY = "linuxdo-dingtalk-nav2"; // "1" = 展开原生侧栏

  function isNav2Open() {
    try { return localStorage.getItem(NAV2_KEY) === "1"; } catch { return false; }
  }

  function setNav2Open(open) {
    try { localStorage.setItem(NAV2_KEY, open ? "1" : "0"); } catch { /* ignore */ }
    document.documentElement.classList.toggle("dingtalk-nav2-open", open);
    const moreBtn = document.querySelector(".dingtalk-rail-more");
    if (moreBtn) {
      moreBtn.classList.toggle("is-on", open);
      moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
      moreBtn.title = open ? "收起话题导航" : "展开话题导航";
    }
  }

  const THEME_MODE_LABELS = Object.freeze({
    light: "浅色模式",
    dark: "深色模式",
    system: "跟随系统"
  });

  function themeModeDescription(mode) {
    return THEME_MODE_LABELS[normalizeThemeMode(mode)];
  }

  function setThemeMenuOpen(open) {
    const menu = document.querySelector(".dingtalk-theme-menu");
    const trigger = document.querySelector(".dingtalk-theme-options");
    if (!menu) return;
    menu.hidden = !open;
    trigger?.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function syncThemeControls() {
    const mode = getThemeMode();
    const dark = isDarkMode();
    const toggle = document.querySelector(".dingtalk-theme-toggle");
    if (toggle) {
      const label = toggle.querySelector(".dingtalk-theme-label");
      const icon = toggle.querySelector(".dingtalk-theme-icon");
      toggle.classList.toggle("is-dark", dark);
      toggle.setAttribute("aria-pressed", dark ? "true" : "false");
      toggle.title = dark ? "切换到浅色模式" : "切换到深色模式";
      if (label) label.textContent = dark ? "浅色模式" : "深色模式";
      if (icon) icon.innerHTML = dark ? ICONS.sun : ICONS.moon;
    }
    const menu = document.querySelector(".dingtalk-theme-menu");
    if (!menu) return;
    menu.querySelectorAll("button[data-theme-mode]").forEach((button) => {
      const active = button.dataset.themeMode === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", active ? "true" : "false");
    });
    const options = document.querySelector(".dingtalk-theme-options");
    if (options) options.title = `外观设置（${themeModeDescription(mode)}）`;
  }

  function bindThemeControls() {
    if (window.__dingtalkThemeControlsBound) return;
    window.__dingtalkThemeControlsBound = true;
    document.addEventListener("click", (event) => {
      if (!event.target.closest(".dingtalk-theme-controls, .dingtalk-theme-menu")) setThemeMenuOpen(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setThemeMenuOpen(false);
    });
  }

  function createThemeControls(rail) {
    const controls = document.createElement("div");
    controls.className = "dingtalk-theme-controls";
    controls.innerHTML =
      `<button type="button" class="dingtalk-rail-item dingtalk-theme-toggle" aria-pressed="false">` +
      `<span class="dingtalk-theme-icon">${ICONS.moon}</span><span class="dingtalk-theme-label">深色模式</span></button>` +
      `<button type="button" class="dingtalk-rail-item dingtalk-theme-options" aria-haspopup="menu" aria-expanded="false">` +
      `<span class="dingtalk-theme-icon">${ICONS.gear}</span><span>外观设置</span></button>`;
    const bottom = rail.querySelector(".dingtalk-rail-bottom");
    if (bottom) bottom.insertBefore(controls, bottom.firstChild);
    else rail.appendChild(controls);
    return controls;
  }

  function createThemeMenu() {
    const menu = document.createElement("div");
    menu.className = "dingtalk-theme-menu";
    menu.hidden = true;
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "外观模式");
    menu.innerHTML =
      `<div class="dingtalk-theme-menu-title">外观模式</div>` +
      `<button type="button" role="menuitemradio" data-theme-mode="light" aria-checked="false">${ICONS.sun}<span>浅色模式</span></button>` +
      `<button type="button" role="menuitemradio" data-theme-mode="dark" aria-checked="false">${ICONS.moon}<span>深色模式</span></button>` +
      `<button type="button" role="menuitemradio" data-theme-mode="system" aria-checked="false">${ICONS.monitorSmall}<span>跟随系统</span></button>`;
    document.body.appendChild(menu);
    menu.addEventListener("click", (event) => {
      const option = event.target.closest("button[data-theme-mode]");
      if (!option) return;
      event.preventDefault();
      event.stopPropagation();
      setThemeMode(option.dataset.themeMode);
      setThemeMenuOpen(false);
    });
    return menu;
  }

  function bindThemeControlButtons(controls) {
    const toggle = controls.querySelector(".dingtalk-theme-toggle");
    if (toggle && !toggle.dataset.bound) {
      toggle.dataset.bound = "1";
      toggle.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        setThemeMode(isDarkMode() ? "light" : "dark");
      });
    }
    const options = controls.querySelector(".dingtalk-theme-options");
    if (options && !options.dataset.bound) {
      options.dataset.bound = "1";
      options.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const menu = document.querySelector(".dingtalk-theme-menu");
        setThemeMenuOpen(!!menu?.hidden);
      });
    }
  }

  function ensureThemeControls(rail) {
    if (!rail || !document.body) return;
    const controls = rail.querySelector(".dingtalk-theme-controls") || createThemeControls(rail);
    if (!document.querySelector(".dingtalk-theme-menu")) createThemeMenu();
    bindThemeControlButtons(controls);
    bindThemeControls();
    syncThemeControls();
  }

  /** 钉钉工作台装饰项；仅消息和底部更多承接真实站点动作。 */
  const RAIL_DECO_ITEMS = [
    { key: "book", icon: "book", label: "通讯录" },
    { key: "doc", icon: "doc", label: "文档" },
    { key: "cal", icon: "cal", label: "日历" },
    { key: "todo", icon: "todo", label: "待办" },
    { key: "meet", icon: "meet", label: "会议" },
    { key: "work", icon: "work", label: "工作台" },
    { key: "disk", icon: "disk", label: "云盘" }
  ];

  const RAIL_GROUP_ITEMS = [
    { key: "unread", icon: "mail", label: "未读", count: true },
    { key: "at", icon: "at", label: "@我" },
    { key: "single", icon: "users", label: "单聊" },
    { key: "group", icon: "users", label: "群聊" },
    { key: "inside", icon: "chat", label: "内部聊天" },
    { key: "outside", icon: "cloud", label: "外部聊天" },
    { key: "mark", icon: "collect", label: "标记" }
  ];

  /* ---------- 组织 chip：点击改名 / 换图标 ---------- */
  const ORG_NAME_KEY = "linuxdo-dingtalk-org-name";
  const ORG_ICON_KEY = "linuxdo-dingtalk-org-icon";

  function getOrgName() {
    try { return localStorage.getItem(ORG_NAME_KEY) || "linux.do"; } catch { return "linux.do"; }
  }

  function getOrgIcon() {
    try { return localStorage.getItem(ORG_ICON_KEY) || "do"; } catch { return "do"; }
  }

  function renderOrgChip(rail) {
    const root = rail || document.querySelector(".dingtalk-rail");
    if (!root) return;
    const logo = root.querySelector(".dingtalk-rail-org-logo");
    const name = root.querySelector(".dingtalk-rail-org-name");
    if (!logo || !name) return;
    const icon = getOrgIcon();
    name.textContent = getOrgName();
    if (/^(https?:\/\/|data:image)/i.test(icon)) {
      logo.innerHTML = `<img src="${escapeHtml(icon)}" alt="">`;
    } else {
      logo.textContent = [...icon].slice(0, 2).join("") || "do";
    }
  }

  function bindOrgChip(rail) {
    const chip = rail?.querySelector(".dingtalk-rail-org-chip");
    if (!chip || chip.dataset.bound === "1") return;
    chip.dataset.bound = "1";
    const logo = chip.querySelector(".dingtalk-rail-org-logo");
    const name = chip.querySelector(".dingtalk-rail-org-name");
    if (logo) {
      logo.title = "点击更换图标（1~2 个字 / emoji / 图片 URL）";
      logo.addEventListener("click", (e) => {
        e.stopPropagation();
        const v = window.prompt("团队图标：1~2 个字、emoji 或图片 URL", getOrgIcon());
        if (v === null) return;
        try { localStorage.setItem(ORG_ICON_KEY, v.trim() || "do"); } catch { /* ignore */ }
        renderOrgChip(rail);
      });
    }
    if (name) {
      name.title = "点击修改团队名称";
      name.addEventListener("click", (e) => {
        e.stopPropagation();
        const v = window.prompt("团队名称", getOrgName());
        if (v === null) return;
        try { localStorage.setItem(ORG_NAME_KEY, v.trim() || "linux.do"); } catch { /* ignore */ }
        renderOrgChip(rail);
      });
    }
  }

  /* ---------- rail 右边缘拖拽调宽 ---------- */
  const RAIL_W_KEY = "linuxdo-dingtalk-rail-width";
  const RAIL_W_MIN = 48;   // 钉钉 7.x 窄图标栏：不再支持拖宽，仅为固定栏保留钳制
  const RAIL_W_MAX = 72;
  const RAIL_W_COMPACT = 999; // 恒为纯图标模式

  function getRailWidth() {
    try {
      const w = parseInt(localStorage.getItem(RAIL_W_KEY), 10);
      if (w >= RAIL_W_MIN && w <= RAIL_W_MAX) return w;
    } catch { /* ignore */ }
    return RAIL_WIDTH;
  }

  function applyRailWidth(w) {
    const width = Math.min(RAIL_W_MAX, Math.max(RAIL_W_MIN, Math.round(w)));
    document.documentElement.style.setProperty("--dt-nav", `${width}px`);
    const rail = document.querySelector(".dingtalk-rail");
    if (rail) rail.classList.toggle("dingtalk-rail-compact", width < RAIL_W_COMPACT);
  }

  function ensureRailResizer() {
    let rz = document.querySelector(".dingtalk-rail-resizer");
    if (rz) return rz;
    rz = document.createElement("div");
    rz.className = "dingtalk-rail-resizer";
    rz.title = "拖动调整侧栏宽度（双击复位）";
    document.body.appendChild(rz);

    let dragging = false;
    let startX = 0;
    let startW = 0;
    rz.addEventListener("pointerdown", (e) => {
      dragging = true;
      startX = e.clientX;
      startW = parseInt(document.documentElement.style.getPropertyValue("--dt-nav"), 10) || getRailWidth();
      rz.classList.add("dragging");
      try { rz.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.preventDefault();
    });
    rz.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      applyRailWidth(startW + e.clientX - startX);
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      rz.classList.remove("dragging");
      const w = parseInt(document.documentElement.style.getPropertyValue("--dt-nav"), 10);
      if (w) {
        try { localStorage.setItem(RAIL_W_KEY, String(w)); } catch { /* ignore */ }
      }
    };
    rz.addEventListener("pointerup", endDrag);
    rz.addEventListener("pointercancel", endDrag);
    rz.addEventListener("dblclick", () => {
      applyRailWidth(RAIL_WIDTH);
      try { localStorage.removeItem(RAIL_W_KEY); } catch { /* ignore */ }
    });
    return rz;
  }

  /* ---------- 中栏会话列表右边缘拖拽调宽 ---------- */
  const LIST_W_KEY = "linuxdo-dingtalk-list-width";
  const LIST_W_MIN = 200;
  const LIST_W_MAX = 420;

  function getListWidth() {
    try {
      const w = parseInt(localStorage.getItem(LIST_W_KEY), 10);
      if (w >= LIST_W_MIN && w <= LIST_W_MAX) return w;
    } catch { /* ignore */ }
    return LIST_WIDTH;
  }

  function applyListWidth(w) {
    const width = Math.min(LIST_W_MAX, Math.max(LIST_W_MIN, Math.round(w)));
    document.documentElement.style.setProperty("--dt-list", `${width}px`);
  }

  function ensureListResizer() {
    let rz = document.querySelector(".dingtalk-list-resizer");
    if (rz) return rz;
    rz = document.createElement("div");
    rz.className = "dingtalk-list-resizer";
    rz.title = "拖动调整会话列表宽度（双击复位）";
    document.body.appendChild(rz);

    let dragging = false;
    let startX = 0;
    let startW = 0;
    rz.addEventListener("pointerdown", (e) => {
      dragging = true;
      startX = e.clientX;
      startW = parseInt(document.documentElement.style.getPropertyValue("--dt-list"), 10) || getListWidth();
      rz.classList.add("dragging");
      try { rz.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.preventDefault();
    });
    rz.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      applyListWidth(startW + e.clientX - startX);
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      rz.classList.remove("dragging");
      const w = parseInt(document.documentElement.style.getPropertyValue("--dt-list"), 10);
      if (w) {
        try { localStorage.setItem(LIST_W_KEY, String(w)); } catch { /* ignore */ }
      }
    };
    rz.addEventListener("pointerup", endDrag);
    rz.addEventListener("pointercancel", endDrag);
    rz.addEventListener("dblclick", () => {
      applyListWidth(LIST_WIDTH);
      try { localStorage.removeItem(LIST_W_KEY); } catch { /* ignore */ }
    });
    return rz;
  }

  function bindRailSearch(rail) {
    if (!rail) return;
    let wrap = rail.querySelector(".dingtalk-rail-search");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "dingtalk-rail-search";
      const head = rail.querySelector(".dingtalk-rail-head");
      if (head && head.nextSibling) rail.insertBefore(wrap, head.nextSibling);
      else rail.prepend(wrap);
    }
    // 旧版装饰块 / 缺 input 时升级为可输入搜索
    if (!wrap.querySelector("input")) {
      wrap.innerHTML = `
        <form action="/search" method="get" role="search">
          ${ICONS.search}
          <input type="search" name="q" placeholder="搜索" autocomplete="off" enterkeyhint="search" aria-label="搜索">
        </form>`;
      delete rail.dataset.searchBound;
    }
    if (rail.dataset.searchBound === "1") return;
    const form = wrap.querySelector("form");
    const input = wrap.querySelector("input");
    if (!form || !input) return;
    rail.dataset.searchBound = "1";

    input.addEventListener("input", () => {
      syncSearchToNative(input.value);
    });
    input.addEventListener("focus", () => {
      syncSearchToNative(input.value);
      const native = getNativeSearchInput();
      if (native && native !== input) {
        try { native.dispatchEvent(new FocusEvent("focus", { bubbles: true })); } catch { /* ignore */ }
      }
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      e.stopPropagation();
      submitNativeSearch(input.value);
    });
  }

  /* ============================== 会话栏搜索 ============================== */

  function bindSearchBox(container) {
    if (!container || container.dataset.searchBound === "1") return;
    const form = container.querySelector(".dingtalk-list-search form");
    const input = form?.querySelector("input");
    if (!form || !input) return;
    container.dataset.searchBound = "1";
    input.addEventListener("input", () => syncSearchToNative(input.value));
    input.addEventListener("focus", () => {
      syncSearchToNative(input.value);
      const native = getNativeSearchInput();
      if (native && native !== input) {
        try { native.dispatchEvent(new FocusEvent("focus", { bubbles: true })); } catch { /* ignore */ }
      }
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      e.stopPropagation();
      submitNativeSearch(input.value);
    });
  }

  function ensureRail() {
    let rail = document.querySelector(".dingtalk-rail");
    // 旧结构重建为钉钉 7.x 展开导航
    if (rail && !rail.querySelector(".dingtalk-rail-groups")) {
      rail.remove();
      rail = null;
    }
    if (rail) {
      bindRailAvatarNotif(rail);
      ensureThemeControls(rail);
      syncRail();
      return rail;
    }
    rail = document.createElement("nav");
    rail.className = "dingtalk-rail dingtalk-rail-compact";
    rail.setAttribute("aria-label", "钉钉工作台导航");

    const head = document.createElement("div");
    head.className = "dingtalk-rail-head";
    head.innerHTML =
      `<div class="me-chip" title="通知与个人菜单">` +
      `<div class="dingtalk-rail-avatar"></div>` +
      `<span class="dingtalk-rail-avatar-badge" style="display:none"></span>` +
      `</div>` +
      `<span class="dingtalk-current-user-name">linux.do</span>` +
      `<div class="dingtalk-rail-org-chip" hidden>` +
      `<span class="dingtalk-rail-org-logo">do</span>` +
      `<span class="dingtalk-rail-org-name">linux.do</span>` +
      `<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 4l3 3 3-3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>` +
      `</div>`;
    rail.appendChild(head);

    const items = document.createElement("div");
    items.className = "dingtalk-rail-items";
    items.innerHTML =
      `<button type="button" class="dingtalk-rail-item active" data-rail-key="chat">${ICONS.msg}<span>消息</span>` +
      `<span class="dingtalk-rail-badge" style="display:none"></span></button>` +
      RAIL_DECO_ITEMS.map((item) =>
        `<button type="button" class="dingtalk-rail-item" data-rail-key="${item.key}">${ICONS[item.icon]}<span>${item.label}</span>${item.dot ? '<i class="dingtalk-rail-dot"></i>' : ""}</button>`
      ).join("");
    rail.appendChild(items);

    const groups = document.createElement("div");
    groups.className = "dingtalk-rail-groups";
    groups.innerHTML = `<div class="dingtalk-rail-group-title">分组</div>` +
      RAIL_GROUP_ITEMS.map((item) =>
        `<button type="button" class="dingtalk-rail-group-item" data-group-key="${item.key}">${ICONS[item.icon]}<span>${item.label}</span>${item.count ? '<b class="dingtalk-group-unread"></b>' : ""}</button>`
      ).join("");
    groups.querySelector('[data-group-key="unread"]')?.addEventListener("click", () => navigateInApp("/unseen"));
    rail.appendChild(groups);

    // 底部「更多」：展开 / 收起话题导航（原生侧栏）
    const bottom = document.createElement("div");
    bottom.className = "dingtalk-rail-bottom";
    const more = document.createElement("button");
    more.type = "button";
    more.className = "dingtalk-rail-item dingtalk-rail-more";
    more.dataset.railKey = "more";
    more.title = "展开话题导航";
    more.setAttribute("aria-expanded", "false");
    more.innerHTML = `${ICONS.more}<span>更多</span>`;
    more.addEventListener("click", () => setNav2Open(!isNav2Open()));
    bottom.appendChild(more);
    rail.appendChild(bottom);

    document.body.appendChild(rail);
    ensureThemeControls(rail);
    renderOrgChip(rail);
    bindOrgChip(rail);
    bindRailAvatarNotif(rail);
    setNav2Open(isNav2Open()); // 同步「更多」高亮态
    syncRail();
    return rail;
  }

  /** 读取 Discourse 未读通知数（与顶栏用户菜单角标同源） */
  function getUnreadNotificationCount() {
    try {
      const owner = getEmberOwner();
      const user =
        safeLookup(owner, "service:current-user") ||
        window.Discourse?.User?.current?.() ||
        null;
      if (user) {
        const pick = (key) => {
          try {
            const v = user.get?.(key);
            if (v != null && v !== "") return Number(v);
          } catch { /* ignore */ }
          const direct = user[key];
          return direct == null || direct === "" ? null : Number(direct);
        };
        const all = pick("all_unread_notifications_count");
        if (all != null && !Number.isNaN(all)) return Math.max(0, all);
        const unread = pick("unread_notifications");
        const high = pick("unread_high_priority_notifications");
        const pm = pick("new_personal_messages_notifications_count");
        const sum = (unread || 0) + (high || 0) + (pm || 0);
        if (sum > 0) return sum;
        if (unread != null && !Number.isNaN(unread)) return Math.max(0, unread);
      }
    } catch { /* ignore */ }

    const domBadge = document.querySelector(
      "#current-user .badge-notification, " +
      ".header-dropdown-toggle.current-user .badge-notification, " +
      "#toggle-current-user .badge-notification, " +
      ".current-user .badge-notification"
    );
    if (domBadge) {
      const text = (domBadge.textContent || "").replace(/\s+/g, "").trim();
      if (/^\d+$/.test(text)) return Number(text);
      if (/\d/.test(text)) {
        const n = parseInt(text, 10);
        if (!Number.isNaN(n)) return Math.min(n, 99);
      }
      // 只有红点/图标、无数字时视为至少 1
      if (domBadge.classList.contains("unread") || domBadge.querySelector("svg")) return 1;
    }
    return 0;
  }

  function syncRail() {
    // 当前用户头像与名称
    const avatarEl = document.querySelector(".dingtalk-rail-avatar");
    if (!avatarEl) return;
    // 头像：取原生当前用户头像
    const img = document.querySelector("#current-user img");
    const name = getCurrentUsername();
    if (img && img.src) {
      if (avatarEl.dataset.bound !== img.src) {
        avatarEl.dataset.bound = img.src;
        avatarEl.innerHTML = `<img src="${escapeHtml(img.src)}" alt="">`;
        avatarEl.style.background = "transparent";
      }
    } else if (name && avatarEl.dataset.bound !== name) {
      avatarEl.dataset.bound = name;
      avatarEl.textContent = avatarLetter(name);
      avatarEl.style.background = avatarColor(name);
    }
    const currentName = document.querySelector(".dingtalk-current-user-name");
    if (currentName) currentName.textContent = name || getOrgName();

    // 头像通知角标
    const notifCount = getUnreadNotificationCount();
    const avatarBadge = document.querySelector(".dingtalk-rail-avatar-badge");
    if (avatarBadge) {
      avatarBadge.style.display = notifCount > 0 ? "" : "none";
      avatarBadge.textContent = notifCount > 99 ? "99+" : String(notifCount);
    }

    // 「消息」项未读（中栏话题求和）
    const unread = listState.topics.reduce((sum, t) => sum + (t.unread || 0) + (t.new_posts || 0), 0);
    const badge = document.querySelector('[data-rail-key="chat"] .dingtalk-rail-badge');
    if (badge) {
      badge.style.display = unread > 0 ? "" : "none";
      badge.textContent = unread > 99 ? "99+" : String(unread);
    }
    const groupUnread = document.querySelector(".dingtalk-group-unread");
    if (groupUnread) groupUnread.textContent = unread > 99 ? "99+" : String(unread || "");
  }

  /* ============================== 左侧头像 hover → 原生通知菜单 ============================== */

  let notifLeaveTimer = null;
  let notifOpenInFlight = false;
  let notifMenuObserver = null;
  let notifPinned = false; // 点击头像钉住；再点头像 / 点外面取消
  let notifWantOpen = false; // 意向开关：避免收起后因仍悬停被 observer 再次捞起
  let notifIgnoreHoverUntil = 0; // 点击收起后短暂忽略 hover，防止立刻再打开

  function findUserMenu() {
    return document.querySelector(".user-menu.revamped.menu-panel, .user-menu.menu-panel, .user-menu");
  }

  function findUserMenuToggle() {
    return document.querySelector(
      "#toggle-current-user, #current-user button, .header-dropdown-toggle.current-user button, .current-user button.icon, #current-user .icon, #current-user summary, button[aria-controls*='user'], .header-dropdown-toggle.current-user"
    );
  }

  function getHeaderService() {
    return safeLookup(getEmberOwner(), "service:header");
  }

  /** 打开/关闭 Discourse 原生 user-menu（优先 Ember header.userVisible） */
  function setUserMenuVisible(visible) {
    const header = getHeaderService();
    if (header) {
      try {
        if ("userVisible" in header) {
          header.userVisible = !!visible;
          return true;
        }
        if (typeof header.set === "function") {
          header.set("userVisible", !!visible);
          return true;
        }
      } catch (err) {
        console.warn("[linuxdo-dingtalk] header.userVisible failed", err);
      }
    }

    const events = safeLookup(getEmberOwner(), "service:app-events");
    if (events && typeof events.trigger === "function") {
      try {
        const isOpen = !!findUserMenu();
        // keyboard-trigger 是 toggle：仅在状态需要变化时触发
        if (!!visible !== isOpen) {
          events.trigger("header:keyboard-trigger", { type: "user" });
        }
        return true;
      } catch (err) {
        console.warn("[linuxdo-dingtalk] app-events user menu failed", err);
      }
    }
    return false;
  }

  function setNotifOpenClass(open) {
    document.documentElement.classList.toggle("dingtalk-notif-open", !!open);
  }

  function positionNotifMenu(menu) {
    if (!menu || !notifWantOpen) return;
    // 不得移动节点：原版 wrapper 依赖父子关系识别菜单内点击。
    menu.classList.add("dingtalk-user-menu-float", "show-avatars");
    // 显隐交给 html.dingtalk-notif-open；这里清掉 Discourse 内联定位
    menu.style.display = "";
    menu.style.visibility = "";
    menu.style.opacity = "";
    menu.style.pointerEvents = "";
    menu.style.position = "";
    menu.style.left = "";
    menu.style.top = "";
    menu.style.right = "";
    menu.style.bottom = "";
    menu.style.transform = "";
    setNotifOpenClass(true);
  }

  function clickUserMenuToggle() {
    const toggle = findUserMenuToggle();
    if (!toggle) return false;
    try {
      toggle.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
    } catch {
      try { toggle.click(); } catch { return false; }
    }
    return true;
  }

  /** 短暂解除顶栏隐藏，让原生 click / Ember 能创建菜单。 */
  function unlockHeaderForNotifClick() {
    let style = document.getElementById("dingtalk-unlock-header");
    if (!style) {
      style = document.createElement("style");
      style.id = "dingtalk-unlock-header";
      style.textContent = `
        html.dingtalk-im-theme.dingtalk-notif-opening .d-header-wrap,
        html.dingtalk-im-theme.dingtalk-notif-opening .d-header {
          opacity: 1 !important;
          clip: auto !important;
          overflow: visible !important;
          width: auto !important;
          height: auto !important;
          max-width: none !important;
          max-height: none !important;
          pointer-events: auto !important;
          z-index: 440 !important;
          top: -9999px !important;
          left: 0 !important;
          position: fixed !important;
        }
      `;
      document.documentElement.appendChild(style);
    }
    document.documentElement.classList.add("dingtalk-notif-opening");
  }

  function lockHeaderAfterNotif() {
    document.documentElement.classList.remove("dingtalk-notif-opening");
  }

  function adoptNotifMenuIfAny() {
    if (!notifWantOpen) return false;
    const menu = findUserMenu();
    if (!menu) return false;
    positionNotifMenu(menu);
    bindNotifMenuHover(menu);
    lockHeaderAfterNotif();
    return true;
  }

  function openNotifMenu() {
    notifWantOpen = true;
    if (adoptNotifMenuIfAny()) {
      // 已打开则确保 Ember 状态同步为可见
      setUserMenuVisible(true);
      return true;
    }
    if (notifOpenInFlight) return false;
    notifOpenInFlight = true;
    ensureNotifMenuObserver();

    let opened = false;
    try {
      opened = setUserMenuVisible(true);
    } catch (err) {
      console.warn("[linuxdo-dingtalk] setUserMenuVisible threw", err);
    }

    // Ember 失败或不立刻出 DOM → 解锁顶栏再点一次原生按钮
    if (!findUserMenu()) {
      unlockHeaderForNotifClick();
      clickUserMenuToggle();
    } else {
      opened = true;
    }

    let tries = 0;
    const poll = setInterval(() => {
      if (adoptNotifMenuIfAny()) {
        notifOpenInFlight = false;
        clearInterval(poll);
        return;
      }
      if (++tries > 24) {
        notifOpenInFlight = false;
        lockHeaderAfterNotif();
        clearInterval(poll);
        console.warn("[linuxdo-dingtalk] openNotifMenu: menu not found", {
          opened,
          hasOwner: !!getEmberOwner(),
          hasHeader: !!getHeaderService(),
          hasToggle: !!findUserMenuToggle()
        });
      }
    }, 50);
    return opened;
  }

  function setNotifPinned(pinned) {
    notifPinned = !!pinned;
    document.documentElement.classList.toggle("dingtalk-notif-pinned", notifPinned);
    const avatar = document.querySelector(".dingtalk-rail-avatar");
    if (avatar) avatar.classList.toggle("is-notif-pinned", notifPinned);
  }

  function resetNotifPresentation() {
    notifWantOpen = false;
    notifOpenInFlight = false;
    clearNotifLeaveTimer();
    setNotifPinned(false);
    setNotifOpenClass(false);
    lockHeaderAfterNotif();
  }

  function closeNotifMenu() {
    const hadNativeMenu = Boolean(findUserMenu());
    resetNotifPresentation();
    try {
      const closed = setUserMenuVisible(false);
      if (!closed && hadNativeMenu && !clickUserMenuToggle()) {
        console.error("[linuxdo-dingtalk] closeNotifMenu: native menu close unavailable");
      }
    } catch (err) {
      console.error("[linuxdo-dingtalk] closeNotifMenu failed", err);
    }
    // 看过通知后刷新角标
    setTimeout(() => syncRail(), 400);
  }

  function clearNotifLeaveTimer() {
    if (notifLeaveTimer) {
      clearTimeout(notifLeaveTimer);
      notifLeaveTimer = null;
    }
  }

  function scheduleCloseNotifMenu() {
    if (notifPinned) return; // 已钉住：移出不关，点外面才关
    clearNotifLeaveTimer();
    notifLeaveTimer = setTimeout(() => {
      notifLeaveTimer = null;
      if (notifPinned) return;
      const avatar = document.querySelector(".dingtalk-rail-avatar");
      const menu = findUserMenu();
      const overAvatar = !!(avatar && avatar.matches(":hover"));
      const overMenu = !!(menu && menu.classList.contains("dingtalk-user-menu-float") && menu.matches(":hover"));
      if (!overAvatar && !overMenu) closeNotifMenu();
    }, 220);
  }

  function bindNotifMenuHover(menu) {
    if (!menu || menu.dataset.dingtalkHoverBound === "1") return;
    menu.dataset.dingtalkHoverBound = "1";
    menu.addEventListener("mouseenter", clearNotifLeaveTimer);
    menu.addEventListener("mouseleave", scheduleCloseNotifMenu);
  }

  function ensureNotifMenuObserver() {
    if (notifMenuObserver) return;
    notifMenuObserver = new MutationObserver(() => {
      if (getViewMode() === "native" || otherThemeActive()) return;
      if (!notifWantOpen) return;
      if (adoptNotifMenuIfAny() || notifOpenInFlight) return;
      // 原版路由或菜单项主动关闭后，同步清掉钉钉侧的钉住/显示状态。
      if (getHeaderService()?.userVisible === false) resetNotifPresentation();
    });
    notifMenuObserver.observe(document.body, { childList: true, subtree: true });
  }

  function isNotifMenuOpen() {
    return notifPinned || document.documentElement.classList.contains("dingtalk-notif-open");
  }

  function ensureNotifOutsideClose() {
    if (window.__dingtalkNotifOutsideBound) return;
    window.__dingtalkNotifOutsideBound = true;
    const onOutside = (e) => {
      if (!isNotifMenuOpen()) return;
      const avatar = document.querySelector(".dingtalk-rail-avatar");
      const menu = document.querySelector(".user-menu.dingtalk-user-menu-float, .dingtalk-user-menu-float");
      const t = e.target;
      if (avatar && (avatar === t || avatar.contains(t))) return;
      if (menu && (menu === t || menu.contains(t))) return;
      notifIgnoreHoverUntil = Date.now() + 400;
      closeNotifMenu();
    };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("mousedown", onOutside, true);
  }

  function stopNotifAvatarPointer(event) {
    if (getViewMode() === "native" || otherThemeActive()) return;
    event.stopPropagation();
  }

  function bindRailAvatarNotif(rail) {
    const avatar = rail?.querySelector(".dingtalk-rail-avatar");
    if (!avatar || avatar.dataset.notifBound === "1") return;
    avatar.dataset.notifBound = "1";
    avatar.removeAttribute("title");
    ensureNotifOutsideClose();
    avatar.addEventListener("pointerdown", stopNotifAvatarPointer);
    avatar.addEventListener("mousedown", stopNotifAvatarPointer);

    avatar.addEventListener("mouseenter", () => {
      if (getViewMode() === "native" || otherThemeActive()) return;
      if (notifPinned) return;
      if (Date.now() < notifIgnoreHoverUntil) return;
      clearNotifLeaveTimer();
      ensureNotifMenuObserver();
      openNotifMenu();
    });
    avatar.addEventListener("mouseleave", scheduleCloseNotifMenu);

    // 点击头像：未钉住 → 钉住；已钉住 → 收起
    avatar.addEventListener("click", (e) => {
      if (getViewMode() === "native" || otherThemeActive()) return;
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
      clearNotifLeaveTimer();

      if (notifPinned) {
        notifIgnoreHoverUntil = Date.now() + 500;
        closeNotifMenu();
        return;
      }

      ensureNotifMenuObserver();
      openNotifMenu();
      setNotifPinned(true);
    });
  }

  /* ============================== 展开栏：站点原生侧栏（原样搬入） ============================== */

  let categoriesCache = null; // [{id,name,slug,color}]

  async function loadCategories() {
    if (categoriesCache) return categoriesCache;
    try {
      const data = await api("/categories.json");
      categoriesCache = (data.category_list && data.category_list.categories) || [];
    } catch {
      categoriesCache = [];
    }
    return categoriesCache;
  }

  function categoryById(id) {
    return (categoriesCache || []).find((c) => c.id === id) || null;
  }

  /* ============================== 中栏：会话列表 ============================== */

  const listState = {
    apiPath: "",
    loadedApiPath: "",
    moreUrl: null,
    loading: false,
    requestSerial: 0,
    topics: [],
    usersById: {}
  };

  const LIST_NAV_KEY = "linuxdo-dingtalk-list-nav"; // "1" = 展开中栏筛选
  // 内存态优先，避免 MutationObserver 回写时把展开瞬间打回去
  let listNavOpen = (() => {
    try { return localStorage.getItem(LIST_NAV_KEY) === "1"; } catch { return false; }
  })();

  const DEFAULT_LIST_NAV = [
    { href: "/latest", label: "最新" },
    { href: "/new", label: "新" },
    { href: "/unseen", label: "未读" },
    { href: "/hot", label: "热门" },
    { href: "/top", label: "排行榜" },
    { href: "/posted", label: "我的帖子" },
    { href: "/read", label: "已读" },
    { href: "/bookmarks", label: "书签" },
    { href: "/categories", label: "类别" }
  ];

  function applyListNavDom() {
    const panel = document.querySelector(".dingtalk-list-panel");
    const nav = document.querySelector(".dingtalk-list-nav");
    const btn = document.querySelector(".dingtalk-list-nav-toggle");
    if (panel) panel.classList.toggle("dingtalk-list-nav-open", listNavOpen);
    if (nav) nav.classList.toggle("open", listNavOpen);
    if (btn) {
      btn.setAttribute("aria-expanded", listNavOpen ? "true" : "false");
      btn.title = listNavOpen ? "收起筛选" : "筛选";
      btn.classList.toggle("is-on", listNavOpen);
      if (!btn.dataset.iconFixed) {
        btn.dataset.iconFixed = "1";
        btn.innerHTML = ICONS.filter;
      }
    }
    if (listNavOpen) syncListNav();
  }

  function setListNavOpen(open) {
    listNavOpen = !!open;
    try { localStorage.setItem(LIST_NAV_KEY, listNavOpen ? "1" : "0"); } catch { /* ignore */ }
    applyListNavDom();
  }

  function collectListNavItems() {
    const native = document.querySelector("#navigation-bar");
    if (native) {
      const items = [...native.querySelectorAll(":scope > li > a, li > a")].map((a) => ({
        href: a.getAttribute("href") || "#",
        label: (a.textContent || "").replace(/\s+/g, " ").trim(),
        active: a.classList.contains("active") || a.getAttribute("aria-current") === "page"
      })).filter((it) => it.label && it.href && it.href !== "#");
      // 去重（有的主题 li>a 会匹配两次）
      const seen = new Set();
      const deduped = items.filter((it) => {
        if (seen.has(it.href)) return false;
        seen.add(it.href);
        return true;
      });
      if (deduped.length) return deduped;
    }
    const path = location.pathname.replace(/\/$/, "") || "/";
    return DEFAULT_LIST_NAV.map((it) => ({
      ...it,
      active: path === it.href || (it.href === "/latest" && path === "/")
    }));
  }

  function syncListNav() {
    const nav = document.querySelector(".dingtalk-list-nav");
    if (!nav) return;
    const items = collectListNavItems();
    const html = items.map((it) =>
      `<a href="${escapeHtml(it.href)}" class="${it.active ? "active" : ""}">${escapeHtml(it.label)}</a>`
    ).join("");
    if (nav.dataset.sig === html) return; // 避免无变化时触发 MutationObserver 死循环
    nav.dataset.sig = html;
    nav.innerHTML = html;
  }

  function getNativeSearchInput() {
    return document.querySelector(
      "#welcome-banner-search-input, .welcome-banner__search-menu .search-term__input, .search-menu .search-term__input, input.search-term__input"
    );
  }

  function setNativeInputValue(input, value) {
    if (!input) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function syncSearchToNative(value) {
    const input = getNativeSearchInput();
    if (!input) return null;
    if (input.value !== value) setNativeInputValue(input, value);
    return input;
  }

  function submitNativeSearch(value) {
    const q = (value || "").trim();
    if (!q) return;
    const input = syncSearchToNative(q) || getNativeSearchInput();
    if (input) {
      try {
        input.focus({ preventScroll: true });
      } catch {
        try { input.focus(); } catch { /* ignore */ }
      }
      for (const type of ["keydown", "keypress", "keyup"]) {
        input.dispatchEvent(new KeyboardEvent(type, {
          key: "Enter",
          code: "Enter",
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true
        }));
      }
      const form = input.closest("form");
      if (form && typeof form.requestSubmit === "function") {
        try { form.requestSubmit(); } catch { /* ignore */ }
      }
    }
    // 站点搜索页不在 IM 锁定路由内，会露出原生结果
    const target = `/search?q=${encodeURIComponent(q)}`;
    if (location.pathname !== "/search" || new URLSearchParams(location.search).get("q") !== q) {
      // 给 Ember 一点时间吃掉 input 事件；若未跳转再兜底
      setTimeout(() => {
        if (!location.pathname.startsWith("/search")) {
          location.assign(target);
        }
      }, 120);
    }
  }

  /** 站内软跳转：避免中栏自定义链接触发浏览器整页重载 */
  function discourseRouteTo(url) {
    if (!url) return false;
    try {
      const mod = discourseRequire("discourse/lib/url");
      const DiscourseURL = mod?.default || mod;
      if (DiscourseURL && typeof DiscourseURL.routeTo === "function") {
        DiscourseURL.routeTo(url);
        return true;
      }
    } catch { /* ignore */ }
    try {
      if (typeof window.Discourse?.URL?.routeTo === "function") {
        window.Discourse.URL.routeTo(url);
        return true;
      }
    } catch { /* ignore */ }
    return false;
  }

  function navigateInApp(url) {
    if (!url) return;
    // 绝对地址收成站内路径
    let path = url;
    try {
      if (/^https?:/i.test(url)) path = new URL(url, location.origin).pathname + new URL(url, location.origin).search + new URL(url, location.origin).hash;
    } catch { /* keep url */ }
    if (discourseRouteTo(path)) {
      scheduleApply();
      return;
    }
    history.pushState({}, "", path);
    scheduleApply();
  }

  function bindListPanelClicks(panel) {
    // v3：含钉钉搜索栏与话题导航按钮；旧面板需重绑
    if (!panel || panel.dataset.linkBound === "3") return;
    panel.dataset.linkBound = "3";
    panel.addEventListener("click", (e) => {
      const addBtn = e.target.closest(".dingtalk-list-add");
      if (addBtn && panel.contains(addBtn)) {
        e.preventDefault();
        e.stopPropagation();
        setNav2Open(!isNav2Open());
        return;
      }

      // 伪装按钮已在按钮自身监听；这里仍兜底一次
      const maskBtn = e.target.closest(".dingtalk-mask-avatar-toggle");
      if (maskBtn && panel.contains(maskBtn)) {
        e.preventDefault();
        e.stopPropagation();
        setMaskAvatar(!isMaskAvatar());
        return;
      }

      const btn = e.target.closest(".dingtalk-list-nav-toggle");
      if (btn && panel.contains(btn)) {
        e.preventDefault();
        e.stopPropagation();
        setListNavOpen(!listNavOpen);
        return;
      }

      // 会话/置顶：拦截默认跳转，走 Discourse SPA / pushState
      const link = e.target.closest("a.dingtalk-conv, .dingtalk-list-nav a");
      if (!link || !panel.contains(link)) return;
      if (e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const href = link.getAttribute("href");
      if (!href || href === "#" || href.startsWith("javascript:")) return;
      e.preventDefault();
      e.stopPropagation();
      navigateInApp(href);
    });
  }

  function ensureListPanel() {
    let panel = document.querySelector(".dingtalk-list-panel");
    // 旧面板缺筛选按钮/容器时重建
    if (panel && (!panel.querySelector(".dingtalk-list-search") || !panel.querySelector(".dingtalk-list-nav-toggle") || !panel.querySelector(".dingtalk-list-nav") || !panel.querySelector(".dingtalk-chip"))) {
      panel.remove();
      panel = null;
    }
    if (panel) {
      bindListPanelClicks(panel);
      bindSearchBox(panel);
      ensureMaskAvatarToggle(panel);
      applyListNavDom();
      return panel;
    }
    panel = document.createElement("div");
    panel.className = "dingtalk-list-panel";
    panel.innerHTML = `
      <div class="dingtalk-list-search">
        <form action="/search" method="get" role="search">
          ${ICONS.search}
          <input type="search" name="q" placeholder="搜索" autocomplete="off" enterkeyhint="search" aria-label="搜索话题">
        </form>
        <button type="button" class="dingtalk-list-add" title="打开话题导航" aria-label="打开话题导航">${ICONS.plus}</button>
      </div>
      <div class="dingtalk-list-header">
        <button type="button" class="dingtalk-chip-icon dingtalk-list-nav-toggle" title="筛选" aria-expanded="false">${ICONS.filter}</button>
        <div class="dingtalk-list-chips">
          <button type="button" class="dingtalk-chip active" data-chip="all">消息<span class="n"></span></button>
          <button type="button" class="dingtalk-chip" data-chip="unread">未读<span class="n"></span></button>
        </div>
        <div class="dingtalk-list-actions">
          <button type="button" class="dingtalk-icon-btn dingtalk-mask-avatar-toggle" title="伪装头像：关（点击开启）" aria-pressed="false">${ICONS.disguise}</button>
        </div>
      </div>
      <div class="dingtalk-list-nav" role="navigation" aria-label="话题筛选"></div>
      <div class="dingtalk-list-body"></div>
    `;
    document.body.appendChild(panel);
    bindListPanelClicks(panel);
    bindSearchBox(panel);
    ensureMaskAvatarToggle(panel);
    panel.querySelectorAll(".dingtalk-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        panel.querySelectorAll(".dingtalk-chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        navigateInApp(chip.dataset.chip === "unread" ? "/unseen" : "/latest");
      });
    });
    panel.querySelector(".dingtalk-list-body").addEventListener("scroll", () => {
      const body = panel.querySelector(".dingtalk-list-body");
      if (body.scrollTop + body.clientHeight >= body.scrollHeight - 120) {
        loadMoreList();
      }
    });
    applyListNavDom();
    return panel;
  }

  function topicHref(topic) {
    const slug = topic.slug || "topic";
    const lastRead = rememberedPostForTopic(topic);
    if (lastRead > 1) return `/t/${slug}/${topic.id}/${lastRead}`;
    return `/t/${slug}/${topic.id}`;
  }

  function convAvatarHtml(topic, usersById) {
    if (isMaskAvatar()) {
      if (isGridMaskTopic(topic)) return disguiseGridAvatar(topic);
      const d = disguiseAvatarForTopic(topic);
      return `<span class="dingtalk-conv-avatar${d.className ? " " + d.className : ""}" style="background:${d.bg};${d.styleExtra}">${d.html}</span>`;
    }
    if (isGroupConversation(topic)) {
      return groupAvatarHtml(topic, usersById || {});
    }
    const poster = (topic.posters || [])[0];
    const user = poster && usersById ? usersById[poster.user_id] : null;
    const displayName = userDisplayName(user, topic.last_poster_username || "?");
    if (user && user.avatar_template) {
      return `<span class="dingtalk-conv-avatar"><img src="${escapeHtml(fullAvatarUrl(user.avatar_template))}" alt="" loading="lazy"></span>`;
    }
    return `<span class="dingtalk-conv-avatar is-text-avatar is-solid" style="background:${avatarColor(displayName)}">${escapeHtml(avatarLetter(displayName))}</span>`;
  }

  function convCategoryTag(topic) {
    if (!categoriesCache || !topic.category_id) return "";
    const cat = categoryById(topic.category_id);
    if (!cat) return "";
    return `<span class="dingtalk-conv-tag">${escapeHtml(cat.name)}</span>`;
  }

  function convRowHtml(topic, usersById) {
    const unread = topic.unread > 0 ? topic.unread : (topic.new_posts > 0 ? topic.new_posts : 0);
    const replyCount = Math.max(0, (topic.posts_count || 1) - 1);
    const summary = topic.last_poster_username
      ? `[${replyCount}条] ${topic.last_poster_username}`
      : `${topic.posts_count || 0} 回复`;
    const tag = convCategoryTag(topic);
    return `
      <a class="dingtalk-conv" href="${escapeHtml(topicHref(topic))}" data-topic-id="${escapeHtml(String(topic.id))}">
        ${convAvatarHtml(topic, usersById)}
        <span class="dingtalk-conv-info">
          <span class="dingtalk-conv-top">
            <span class="dingtalk-conv-title">
              <span class="dingtalk-conv-name">${escapeHtml(topic.title)}</span>
              ${tag}
            </span>
            <span class="dingtalk-conv-time">${escapeHtml(formatTime(topic.bumped_at || topic.last_activity_at || topic.created_at))}</span>
          </span>
          <span class="dingtalk-conv-bottom">
            <span class="dingtalk-conv-msg">${escapeHtml(summary)}</span>
            ${unread ? `<span class="dingtalk-conv-badge">${unread > 99 ? "99+" : unread}</span>` : ""}
          </span>
        </span>
      </a>`;
  }

  function isGroupConversation(topic) {
    return Math.abs(Number(topic.id) || 0) % 2 === 1;
  }

  function groupAvatarHtml(topic, usersById) {
    const all = Object.values(usersById || {})
      .filter((u) => u && u.avatar_template)
      .map((u) => u.avatar_template);
    const tpls = seededShuffle(all, Number(topic.id) || 1).slice(0, 9);
    const seed = Math.abs(Number(topic.id) || 0);
    const placeholder = surnameForTopic(topic);
    const cells = [];
    for (let i = 0; i < 9; i++) {
      const tpl = tpls[i];
      if (tpl) {
        cells.push(`<img src="${escapeHtml(fullAvatarUrl(tpl))}" alt="" loading="lazy">`);
      } else {
        const color = MASK_GRID_BLUES[(seed + i) % MASK_GRID_BLUES.length];
        cells.push(`<span style="background:${color};color:#fff;display:flex;align-items:center;justify-content:center;font-size:7px;font-weight:700;line-height:1;">${escapeHtml(placeholder)}</span>`);
      }
    }
    return `<span class="dingtalk-conv-avatar is-group">${cells.join("")}</span>`;
  }

  function renderListRows() {
    const body = document.querySelector(".dingtalk-list-body");
    if (!body) return;
    const usersById = listState.usersById || {};
    body.innerHTML =
      listState.topics.map((t) => convRowHtml(t, usersById)).join("") +
      `<div class="dingtalk-list-status">${listState.moreUrl ? "下拉加载更多…" : (listState.topics.length ? "没有更多了" : "")}</div>`;
    syncListChips();
    syncListActive();
  }

  /** 中栏 chips 计数：消息 = 已加载话题数，未读 = unread/new_posts 求和 */
  function syncListChips() {
    const allN = document.querySelector('.dingtalk-chip[data-chip="all"] .n');
    const unreadN = document.querySelector('.dingtalk-chip[data-chip="unread"] .n');
    if (allN) allN.textContent = listState.topics.length ? String(listState.topics.length) : "";
    if (unreadN) {
      const n = listState.topics.reduce((sum, t) => sum + (t.unread || 0) + (t.new_posts || 0), 0);
      unreadN.textContent = n > 0 ? String(n > 99 ? "99+" : n) : "";
    }
  }

  function syncListActive() {
    const currentId = topicIdFromPath(location.pathname);
    for (const row of document.querySelectorAll(".dingtalk-conv")) {
      row.classList.toggle("active", currentId != null && Number(row.dataset.topicId) === currentId);
    }
  }

  function applyListJson(data, append) {
    const topics = (data.topic_list && data.topic_list.topics) || [];
    const users = data.users || [];
    const usersById = append ? { ...(listState.usersById || {}) } : {};
    for (const u of users) usersById[u.id] = u;
    listState.usersById = usersById;
    const existing = new Set(append ? listState.topics.map((t) => t.id) : []);
    const fresh = topics.filter((t) => !existing.has(t.id));
    listState.topics = append ? listState.topics.concat(fresh) : topics;
    const more = data.topic_list && data.topic_list.more_topics_url;
    listState.moreUrl = more ? more.replace(/\.json\b/, ".json") : null;
    renderListRows();
    syncRail();
  }

  async function loadList(apiPath, force) {
    if (!apiPath) return;
    // 用列表 API 做缓存键：进帖子时 pathname 会变，但不应重拉会话列表
    if (!force && listState.loadedApiPath === apiPath && listState.topics.length) {
      syncListActive();
      return;
    }
    if (!force && listState.loading && listState.apiPath === apiPath) return;
    const requestSerial = ++listState.requestSerial;
    listState.loading = true;
    listState.apiPath = apiPath;
    try {
      const data = await api(apiPath);
      if (requestSerial !== listState.requestSerial) return;
      applyListJson(data, false);
      listState.loadedApiPath = apiPath;
    } catch (error) {
      if (requestSerial !== listState.requestSerial) return;
      console.error("[linuxdo-dingtalk] list load failed", { apiPath, error });
      const body = document.querySelector(".dingtalk-list-body");
      const reason = error instanceof Error ? error.message : String(error);
      if (!body) return;
      if (error?.httpStatus === 403) {
        // 站点拒绝访问：多为未登录或 Cloudflare 质询。不再强制切换视图，交给用户决定。
        body.innerHTML = `
          <div class="dingtalk-list-status">列表加载失败：站点拒绝访问（HTTP 403）。多为未登录或 Cloudflare 人机验证：点下方按钮去原生视图完成登录 / 验证，再切回来即可。</div>
          <div style="display:flex; gap:8px; justify-content:center; padding:12px 20px;">
            <button class="dingtalk-empty-btn" data-act="retry">重试</button>
            <button class="dingtalk-empty-btn" data-act="native">去原生视图登录 / 验证</button>
          </div>`;
        body.querySelectorAll("button[data-act]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (btn.dataset.act === "retry") {
              loadList(apiPath, true);
            } else {
              setViewMode("native");
              location.reload();
            }
          });
        });
        return;
      }
      body.innerHTML = `<div class="dingtalk-list-status">列表加载失败：${escapeHtml(reason)}</div>`;
    } finally {
      if (requestSerial === listState.requestSerial) listState.loading = false;
    }
  }

  async function loadMoreList() {
    if (!listState.moreUrl || listState.loading) return;
    const requestSerial = ++listState.requestSerial;
    listState.loading = true;
    try {
      const data = await api(listState.moreUrl);
      if (requestSerial !== listState.requestSerial) return;
      applyListJson(data, true);
    } catch (error) {
      if (requestSerial === listState.requestSerial) {
        console.error("[linuxdo-dingtalk] load more topics failed", error);
      }
    } finally {
      if (requestSerial === listState.requestSerial) listState.loading = false;
    }
  }

  /* ============================== 右栏：聊天详情 ============================== */

  const chatState = {
    topicId: null,
    slug: "",
    loading: false,
    stream: [],        // 全部 post id 顺序
    postsByNumber: new Map(), // 已加载楼层，供回复关系与摘要解析
    renderedFirstIdx: 0, // stream 中已渲染的起始下标
    renderedLastIdx: -1, // stream 中已渲染的结束下标
    renderedLastNumber: 0, // 已渲染的最大 post_number
    hasOlder: false,
    hasNewer: false,
    title: "",
    replyTotal: 0,
    topicBookmarked: false,
    pinnedPost: 0,
    pinningScroll: false
  };

  let suppressHistoryApply = false;

  const composerBridgeState = {
    topicId: null,
    nativeTopicId: null,
    nativeReplyToPostNumber: null,
    replyToPostNumber: null,
    connecting: null,
    connectingTarget: null,
    connectionSerial: 0,
    submitting: false,
    uploading: false,
    drafts: new Map()
  };

  const editState = {
    postId: null,
    postNumber: null,
    requestSerial: 0,
    loading: false,
    saving: false,
    uploading: false,
    trigger: null
  };

  function normalizeWatermarkText(value) {
    return String(value ?? "").trim().replace(/\s+/g, " ");
  }

  function validateWatermarkSettings(settings) {
    const text = normalizeWatermarkText(settings.text);
    if (text.length > WATERMARK_MAX_LENGTH) {
      throw new RangeError(`水印文字不能超过 ${WATERMARK_MAX_LENGTH} 个字符`);
    }
    if (settings.enabled && !text) throw new Error("启用水印前请填写水印文字");
    return Object.freeze({ enabled: Boolean(settings.enabled), text });
  }

  function getWatermarkSettings() {
    const storedText = localStorage.getItem(WATERMARK_TEXT_KEY);
    return validateWatermarkSettings({
      enabled: localStorage.getItem(WATERMARK_ENABLED_KEY) === "1",
      text: storedText === null ? DEFAULT_WATERMARK_TEXT : storedText
    });
  }

  function watermarkBackgroundImage(text) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WATERMARK_TILE_WIDTH}" height="${WATERMARK_TILE_HEIGHT}" viewBox="0 0 ${WATERMARK_TILE_WIDTH} ${WATERMARK_TILE_HEIGHT}"><text x="150" y="82" text-anchor="middle" fill="#7890AA" fill-opacity="0.14" font-family="Microsoft YaHei UI, PingFang SC, sans-serif" font-size="15" transform="rotate(-18 150 82)">${escapeHtml(text)}</text></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  function renderWatermark(settings) {
    const text = normalizeWatermarkText(settings.text);
    const enabled = Boolean(settings.enabled && text);
    const body = document.querySelector(".dingtalk-chat-body");
    if (body) {
      body.style.backgroundImage = enabled ? watermarkBackgroundImage(text) : "none";
      body.classList.toggle("has-watermark", enabled);
    }
    const button = document.querySelector(".dingtalk-watermark-settings");
    if (!button) return;
    button.classList.toggle("is-on", enabled);
    button.setAttribute("aria-pressed", enabled ? "true" : "false");
    button.title = enabled ? "背景水印：已开启" : "背景水印设置";
  }

  function saveWatermarkSettings(settings) {
    const value = validateWatermarkSettings(settings);
    localStorage.setItem(WATERMARK_TEXT_KEY, value.text);
    localStorage.setItem(WATERMARK_ENABLED_KEY, value.enabled ? "1" : "0");
    renderWatermark(value);
    return value;
  }

  function watermarkFormSettings(panel) {
    return {
      enabled: panel.querySelector(".dingtalk-watermark-enabled").checked,
      text: panel.querySelector(".dingtalk-watermark-text").value
    };
  }

  function setWatermarkError(panel, message) {
    panel.querySelector(".dingtalk-watermark-error").textContent = message || "";
  }

  function openWatermarkSettings(panel) {
    const settings = getWatermarkSettings();
    const dialog = panel.querySelector(".dingtalk-watermark-panel");
    dialog.querySelector(".dingtalk-watermark-enabled").checked = settings.enabled;
    dialog.querySelector(".dingtalk-watermark-text").value = settings.text;
    setWatermarkError(panel, "");
    dialog.hidden = false;
    panel.querySelector(".dingtalk-watermark-settings").setAttribute("aria-expanded", "true");
    dialog.querySelector(".dingtalk-watermark-text").focus();
  }

  function closeWatermarkSettings(panel) {
    panel.querySelector(".dingtalk-watermark-panel").hidden = true;
    panel.querySelector(".dingtalk-watermark-settings").setAttribute("aria-expanded", "false");
    renderWatermark(getWatermarkSettings());
  }

  function previewWatermarkSettings(panel) {
    const settings = watermarkFormSettings(panel);
    const text = normalizeWatermarkText(settings.text);
    const message = settings.enabled && !text ? "启用水印前请填写水印文字" : "";
    setWatermarkError(panel, message);
    renderWatermark(settings);
  }

  function bindWatermarkSettings(panel) {
    if (panel.dataset.watermarkBound === "1") return;
    panel.dataset.watermarkBound = "1";
    const dialog = panel.querySelector(".dingtalk-watermark-panel");
    panel.querySelector(".dingtalk-watermark-settings").addEventListener("click", () => openWatermarkSettings(panel));
    dialog.querySelectorAll(".dingtalk-watermark-close, .dingtalk-watermark-cancel").forEach((button) => {
      button.addEventListener("click", () => closeWatermarkSettings(panel));
    });
    dialog.querySelector(".dingtalk-watermark-save").addEventListener("click", () => {
      try {
        saveWatermarkSettings(watermarkFormSettings(panel));
        closeWatermarkSettings(panel);
      } catch (error) {
        console.error("[Linux DO 钉钉] 保存水印失败", error);
        setWatermarkError(panel, error instanceof Error ? error.message : String(error));
      }
    });
    dialog.querySelector(".dingtalk-watermark-enabled").addEventListener("change", () => previewWatermarkSettings(panel));
    dialog.querySelector(".dingtalk-watermark-text").addEventListener("input", () => previewWatermarkSettings(panel));
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeWatermarkSettings(panel);
    });
  }

  let imageViewerTrigger = null;

  function isPreviewableChatImage(image) {
    if (!(image instanceof HTMLImageElement)) return false;
    if (!image.closest(".dingtalk-msg-bubble")) return false;
    return !image.matches(".emoji, .site-icon, .avatar, [role='emoji']");
  }

  function normalizePreviewImageUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (/^data:image\//i.test(raw)) return raw;
    try {
      const url = new URL(raw, location.href);
      if (["http:", "https:", "blob:"].includes(url.protocol)) return url.href;
      console.warn("[Linux DO 钉钉] 已拒绝不支持的图片地址协议", url.protocol);
    } catch (error) {
      console.warn("[Linux DO 钉钉] 图片地址解析失败", raw, error);
    }
    return "";
  }

  function previewImageSource(image) {
    const lightbox = image.closest("a.lightbox, .lightbox-wrapper a[href]");
    const candidates = [
      image.getAttribute("data-large-src"),
      image.getAttribute("data-orig-src"),
      image.getAttribute("data-original"),
      lightbox?.getAttribute("href"),
      image.currentSrc,
      image.getAttribute("src")
    ];
    for (const candidate of candidates) {
      const url = normalizePreviewImageUrl(candidate);
      if (url) return url;
    }
    return "";
  }

  function normalizeImageViewerScale(value) {
    const scale = Number(value);
    if (!Number.isFinite(scale)) return IMAGE_VIEWER_DEFAULT_SCALE;
    return Math.min(IMAGE_VIEWER_MAX_SCALE, Math.max(IMAGE_VIEWER_MIN_SCALE, scale));
  }

  function getImageViewerScale(viewer) {
    return normalizeImageViewerScale(viewer?.dataset.zoomScale);
  }

  function setImageViewerScale(viewer, value) {
    const scale = normalizeImageViewerScale(value);
    const image = viewer.querySelector(".dingtalk-image-viewer-image");
    const percentage = viewer.querySelector(".dingtalk-image-viewer-zoom strong");
    viewer.dataset.zoomScale = String(scale);
    image.style.setProperty("--dingtalk-image-viewer-scale", String(scale));
    if (percentage) percentage.textContent = `${Math.round(scale * IMAGE_VIEWER_PERCENT_MULTIPLIER)}%`;
  }

  function normalizedImageViewerWheelDelta(event) {
    if (event.deltaMode === WHEEL_DELTA_LINE_MODE) {
      return event.deltaY * IMAGE_VIEWER_LINE_HEIGHT_PX;
    }
    if (event.deltaMode === WHEEL_DELTA_PAGE_MODE) return event.deltaY * window.innerHeight;
    return event.deltaY;
  }

  function handleImageViewerWheel(viewer, event) {
    if (viewer.hidden || event.target.closest(".dingtalk-image-viewer-close")) return;
    const delta = normalizedImageViewerWheelDelta(event);
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    const factor = Math.exp(-delta * IMAGE_VIEWER_WHEEL_SENSITIVITY);
    setImageViewerScale(viewer, getImageViewerScale(viewer) * factor);
  }

  function ensureImageViewer() {
    let viewer = document.querySelector(".dingtalk-image-viewer");
    if (viewer) return viewer;
    viewer = document.createElement("div");
    viewer.className = "dingtalk-image-viewer";
    viewer.hidden = true;
    viewer.setAttribute("role", "dialog");
    viewer.setAttribute("aria-modal", "true");
    viewer.setAttribute("aria-label", "图片预览");
    viewer.innerHTML = `
      <button type="button" class="dingtalk-image-viewer-close" aria-label="关闭图片预览">
        <b aria-hidden="true">×</b><span>关闭</span>
      </button>
      <div class="dingtalk-image-viewer-zoom" aria-hidden="true"><strong>100%</strong><span>滚轮缩放</span></div>
      <div class="dingtalk-image-viewer-stage"><img class="dingtalk-image-viewer-image" alt=""></div>
      <div class="dingtalk-image-viewer-caption" aria-live="polite"></div>`;
    document.body.appendChild(viewer);
    viewer.addEventListener("click", (event) => {
      const close = event.target.closest(".dingtalk-image-viewer-close");
      if (close || event.target === viewer || event.target.classList.contains("dingtalk-image-viewer-stage")) {
        closeImageViewer();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !viewer.hidden) closeImageViewer();
    });
    viewer.addEventListener("wheel", (event) => handleImageViewerWheel(viewer, event), { passive: false });
    return viewer;
  }

  function openImageViewer(sourceImage) {
    const src = previewImageSource(sourceImage);
    if (!src) {
      console.error("[Linux DO 钉钉] 无法预览图片：未找到有效图片地址", sourceImage);
      return;
    }
    const viewer = ensureImageViewer();
    const image = viewer.querySelector(".dingtalk-image-viewer-image");
    const caption = viewer.querySelector(".dingtalk-image-viewer-caption");
    const label = sourceImage.alt?.trim() || "图片预览";
    imageViewerTrigger = sourceImage;
    image.alt = label;
    setImageViewerScale(viewer, IMAGE_VIEWER_DEFAULT_SCALE);
    caption.textContent = "图片加载中…";
    image.onload = () => { caption.textContent = label; };
    image.onerror = () => {
      caption.textContent = "图片加载失败";
      console.error("[Linux DO 钉钉] 图片预览加载失败", src);
    };
    viewer.hidden = false;
    document.documentElement.classList.add("dingtalk-image-viewer-open");
    image.src = src;
    viewer.querySelector(".dingtalk-image-viewer-close").focus({ preventScroll: true });
  }

  function closeImageViewer() {
    const viewer = document.querySelector(".dingtalk-image-viewer");
    document.documentElement.classList.remove("dingtalk-image-viewer-open");
    if (!viewer) return;
    viewer.hidden = true;
    setImageViewerScale(viewer, IMAGE_VIEWER_DEFAULT_SCALE);
    const image = viewer.querySelector(".dingtalk-image-viewer-image");
    image.onload = null;
    image.onerror = null;
    image.removeAttribute("src");
    if (imageViewerTrigger?.isConnected) imageViewerTrigger.focus({ preventScroll: true });
    imageViewerTrigger = null;
  }

  function hydrateChatImages(root) {
    root.querySelectorAll(".dingtalk-msg-bubble img").forEach((image) => {
      if (!isPreviewableChatImage(image)) return;
      image.tabIndex = 0;
      image.setAttribute("role", "button");
      if (!image.title) image.title = "点击查看大图";
    });
  }

  function editUi() {
    const dialog = document.querySelector(".dingtalk-edit-dialog");
    return {
      dialog,
      input: dialog?.querySelector(".dingtalk-edit-input"),
      save: dialog?.querySelector(".dingtalk-edit-save"),
      status: dialog?.querySelector(".dingtalk-edit-status"),
      title: dialog?.querySelector(".dingtalk-edit-dialog-title")
    };
  }

  function setEditStatus(message, kind = "") {
    const { status } = editUi();
    if (!status) return;
    status.textContent = message || "";
    status.className = `dingtalk-edit-status${kind ? ` ${kind}` : ""}`;
  }

  function updateEditSaveState() {
    const { input, save } = editUi();
    if (!input || !save) return;
    save.disabled = editState.loading || editState.saving || editState.uploading || !input.value.trim();
  }

  function closeEditDialog(force = false) {
    if ((editState.saving || editState.uploading) && !force) return;
    const { dialog, input } = editUi();
    const trigger = editState.trigger;
    editState.requestSerial += 1;
    editState.postId = null;
    editState.postNumber = null;
    editState.loading = false;
    editState.saving = false;
    editState.uploading = false;
    editState.trigger = null;
    if (dialog) dialog.hidden = true;
    if (input) {
      input.disabled = false;
      input.value = "";
    }
    setEditStatus("");
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }

  function handleEditDialogClick(event) {
    const { dialog } = editUi();
    const action = event.target.closest("[data-edit-action]")?.dataset.editAction;
    if (event.target === dialog || action === "close" || action === "cancel") {
      closeEditDialog();
      return;
    }
    if (action === "save") submitEditedPost();
  }

  function handleEditDialogKeydown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeEditDialog();
      return;
    }
    if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    submitEditedPost();
  }

  function ensureEditDialog() {
    let dialog = document.querySelector(".dingtalk-edit-dialog");
    if (dialog) return dialog;
    dialog = document.createElement("div");
    dialog.className = "dingtalk-edit-dialog";
    dialog.hidden = true;
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "dingtalk-edit-dialog-title");
    dialog.innerHTML = `
      <div class="dingtalk-edit-dialog-card">
        <div class="dingtalk-edit-dialog-head">
          <strong id="dingtalk-edit-dialog-title" class="dingtalk-edit-dialog-title">编辑消息</strong>
          <button type="button" class="dingtalk-edit-dialog-close" data-edit-action="close" aria-label="关闭">×</button>
        </div>
        <textarea class="dingtalk-edit-input" aria-label="消息原文" placeholder="正在读取消息原文…"></textarea>
        <div class="dingtalk-edit-status" role="alert" aria-live="polite"></div>
        <div class="dingtalk-edit-dialog-actions">
          <button type="button" data-edit-action="cancel">取消</button>
          <button type="button" class="dingtalk-edit-save" data-edit-action="save" disabled>保存</button>
        </div>
      </div>`;
    document.body.appendChild(dialog);
    dialog.addEventListener("click", handleEditDialogClick);
    dialog.addEventListener("keydown", handleEditDialogKeydown);
    const input = dialog.querySelector(".dingtalk-edit-input");
    input.addEventListener("input", updateEditSaveState);
    input.addEventListener("paste", handleEditPaste);
    return dialog;
  }

  function ensureChatPanel() {
    let panel = document.querySelector(".dingtalk-chat-panel");
    if (panel && (!panel.querySelector(".dingtalk-chat-compose") || !panel.querySelector(".dingtalk-pinned-banner") ||
      !panel.querySelector(".dingtalk-watermark-panel") || !panel.querySelector(".dingtalk-image-input") ||
      !panel.querySelector('[data-composer-action="emoji"]') || !panel.querySelector('[data-composer-action="pic"]') ||
      !panel.querySelector(".dingtalk-topic-bookmark"))) {
      panel.remove();
      panel = null;
    }
    if (panel) {
      if (!panel.dataset.composeBound) {
        panel.dataset.composeBound = "1";
        bindChatPanelEvents(panel);
      }
      bindWatermarkSettings(panel);
      renderWatermark(getWatermarkSettings());
      wireComposeButton(panel);
      bindUserCardEvents(panel);
      ensureEditDialog();
      return panel;
    }
    panel = document.createElement("div");
    panel.className = "dingtalk-chat-panel";
    panel.dataset.empty = "1";
    panel.dataset.composeBound = "1";
    const toolKeys = [
      ["emoji", "表情"],
      ["cut", "截图"],
      ["folder", "附件"],
      ["pic", "发送图片"],
      ["plus", "更多"]
    ];
    const toolsHtml = toolKeys.map(([key, label]) => {
      const popup = key === "emoji" ? ' aria-haspopup="dialog" aria-expanded="false"' : "";
      return `<button type="button" class="dingtalk-icon-btn" data-composer-action="${key}" title="${label}" aria-label="${label}"${popup}>${ICONS[key]}</button>`;
    }).join("");
    const headTools = ["cam", "phone", "users", "dots"].map((k) => {
      const dot = k === "users" ? '<span class="dot"></span>' : "";
      return `<button type="button" class="dingtalk-icon-btn" title="${k}" tabindex="-1">${dot}${ICONS[k]}</button>`;
    }).join("");
    panel.innerHTML = `
      <div class="dingtalk-chat-header">
        <div class="dingtalk-chat-head-main">
          <span class="dingtalk-chat-avatar" style="display:none"></span>
          <div class="dingtalk-chat-titles">
            <div class="dingtalk-chat-title-row">
              <span class="dingtalk-chat-title"></span>
              <span class="dingtalk-chat-count" style="display:none"></span>
              <span class="dingtalk-chat-chips"></span>
            </div>
            <div class="dingtalk-chat-sub"></div>
          </div>
        </div>
        <div class="dingtalk-chat-tools">${headTools}</div>
        <div class="dingtalk-chat-actions">
          <button type="button" class="dingtalk-icon-btn dingtalk-topic-bookmark" title="收藏话题" aria-label="收藏话题" aria-pressed="false">${ICONS.bookmark}</button>
          <button type="button" class="dingtalk-icon-btn dingtalk-watermark-settings" title="背景水印设置" aria-label="背景水印设置" aria-expanded="false" aria-pressed="false">${ICONS.watermark}</button>
          <button class="dingtalk-icon-btn dingtalk-chat-refresh" title="刷新本话题">${ICONS.refresh}</button>
          <button class="dingtalk-icon-btn dingtalk-chat-native" title="切换原生视图">${ICONS.external}</button>
        </div>
      </div>
      <section class="dingtalk-watermark-panel" aria-label="聊天背景水印" hidden>
        <div class="dingtalk-watermark-head">
          <strong>聊天背景水印</strong>
          <button type="button" class="dingtalk-watermark-close" title="关闭" aria-label="关闭">×</button>
        </div>
        <label class="dingtalk-watermark-switch-row">
          <span>启用水印</span>
          <span class="dingtalk-watermark-switch">
            <input type="checkbox" class="dingtalk-watermark-enabled">
            <i aria-hidden="true"></i>
          </span>
        </label>
        <label class="dingtalk-watermark-field">
          <span>水印文字</span>
          <input type="text" class="dingtalk-watermark-text" maxlength="${WATERMARK_MAX_LENGTH}" placeholder="例如：姓名 / 工号 / 公司名称">
        </label>
        <div class="dingtalk-watermark-hint">文字会以斜向重复方式显示，仅保存在当前浏览器。</div>
        <div class="dingtalk-watermark-error" role="alert"></div>
        <div class="dingtalk-watermark-actions">
          <button type="button" class="dingtalk-watermark-cancel">取消</button>
          <button type="button" class="dingtalk-watermark-save">保存</button>
        </div>
      </section>
      <div class="dingtalk-pinned-banner" style="display:none">
        <span class="dingtalk-pinned-avatar"></span>
        <span class="dingtalk-pinned-content"></span>
        <button type="button" class="dingtalk-pinned-close" title="收起">×</button>
      </div>
      <div class="dingtalk-chat-body"></div>
      <div class="dingtalk-composer">
        <div class="dingtalk-composer-card">
          <div class="dingtalk-composer-tools">${toolsHtml}<input class="dingtalk-image-input" type="file" accept="image/*" multiple aria-label="选择图片"><span class="dingtalk-compose-status" aria-live="polite"></span><div class="spacer"></div><button type="button" class="dingtalk-send-btn" disabled>发送</button></div>
          <div class="dingtalk-reply-target" hidden><span></span><button type="button" class="dingtalk-reply-cancel" aria-label="取消指定回复">×</button></div>
          <textarea class="dingtalk-chat-compose" data-dingtalk-compose="1" rows="3" aria-label="消息" placeholder="发送消息"></textarea>
        </div>
      </div>
    `;
    document.body.appendChild(panel);
    bindChatPanelEvents(panel);
    bindUserCardEvents(panel);
    bindWatermarkSettings(panel);
    renderWatermark(getWatermarkSettings());
    ensureEditDialog();
    panel.querySelector(".dingtalk-pinned-close")?.addEventListener("click", () => {
      const banner = panel.querySelector(".dingtalk-pinned-banner");
      if (banner) banner.style.display = "none";
    });
    wireComposeButton(panel);
    return panel;
  }

  function memberAvatarHtml(user) {
    const name = userDisplayName(user, user?.username || "?");
    if (!isMaskAvatar() && user?.avatar_template) {
      return `<span class="dingtalk-member-avatar"${userCardAttributes(user)}><img src="${escapeHtml(fullAvatarUrl(user.avatar_template))}" alt=""></span>`;
    }
    return `<span class="dingtalk-member-avatar" style="background:${avatarColor(name)}"${userCardAttributes(user)}>${escapeHtml(avatarLetter(name))}</span>`;
  }

  function topicParticipants(data, posts) {
    const source = [...(data?.details?.participants || []), ...(posts || [])];
    const seen = new Set();
    return source.filter((user) => {
      const key = normalizeUsername(user?.username) || String(user?.id || "");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function memberRowHtml(user, role) {
    const name = userDisplayName(user, user?.username || "?");
    const roleHtml = role ? `<span class="dingtalk-member-role">${escapeHtml(role)}</span>` : "";
    return `<div class="dingtalk-member-row">${memberAvatarHtml(user)}<span class="dingtalk-member-name">${escapeHtml(name)}</span>${roleHtml}</div>`;
  }

  function ensureMemberPanel() {
    let panel = document.querySelector(".dingtalk-member-panel");
    if (panel) {
      bindUserCardEvents(panel);
      return panel;
    }
    panel = document.createElement("aside");
    panel.className = "dingtalk-member-panel";
    panel.innerHTML = `
      <div class="dingtalk-member-header">
        <span>群成员 · <b class="dingtalk-member-count">0</b></span>
        <span class="dingtalk-member-actions">${ICONS.mail}${ICONS.dots}</span>
      </div>
      <div class="dingtalk-member-body"></div>`;
    document.body.appendChild(panel);
    bindUserCardEvents(panel);
    return panel;
  }

  function renderMemberPanel(data, posts) {
    const panel = ensureMemberPanel();
    const users = topicParticipants(data, posts);
    const owner = posts.find((post) => post.post_number === 1) || users[0] || null;
    const others = users.filter((user) => normalizeUsername(user.username) !== normalizeUsername(owner?.username));
    const total = data.participant_count || users.length;
    panel.querySelector(".dingtalk-member-count").textContent = String(total);
    panel.querySelector(".dingtalk-member-body").innerHTML =
      `<div class="dingtalk-member-section"><div class="dingtalk-member-section-title">群主/管理员</div>${owner ? memberRowHtml(owner, "群主") : ""}</div>` +
      `<div class="dingtalk-member-section"><div class="dingtalk-member-section-title">群成员</div>${others.map((user) => memberRowHtml(user, "")).join("")}</div>`;
    document.documentElement.classList.add("dingtalk-members-open");
  }

  function renderPinnedBanner(posts) {
    const banner = document.querySelector(".dingtalk-pinned-banner");
    if (!banner) return;
    const pinned = posts.find((post) => post.pinned || post.pinned_at);
    if (!pinned) {
      banner.style.display = "none";
      syncUserCardElement(".dingtalk-pinned-avatar", null);
      return;
    }
    const name = userDisplayName(pinned, pinned.username || "?");
    const text = String(pinned.cooked || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const avatar = banner.querySelector(".dingtalk-pinned-avatar");
    avatar.textContent = avatarLetter(name);
    syncUserCardElement(".dingtalk-pinned-avatar", pinned);
    banner.querySelector(".dingtalk-pinned-content").innerHTML = `<b>${escapeHtml(name)}置顶了</b><span>${escapeHtml(text.slice(0, 96) || "[消息]")}</span>`;
    banner.style.display = "flex";
  }

  function wireComposeButton(panel) {
    const input = panel.querySelector(".dingtalk-chat-compose");
    if (!input || input.dataset.wired === "1") return;
    input.dataset.wired = "1";
    input.addEventListener("focus", (event) => {
      event.stopPropagation();
    });
    input.addEventListener("input", (event) => {
      event.stopPropagation();
      handleComposerInput(input);
    });
    ["beforeinput", "keypress", "keyup", "compositionstart", "compositionupdate", "compositionend"].forEach((type) => {
      input.addEventListener(type, (event) => event.stopPropagation());
    });
    input.addEventListener("keydown", handleComposerKeydown);
    input.addEventListener("paste", handleComposerPaste);
    input.addEventListener("drop", handleComposerDrop);
    input.addEventListener("dragover", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    panel.querySelector(".dingtalk-image-input")?.addEventListener("change", handleComposerFileChange);
    panel.querySelector(".dingtalk-send-btn")?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      submitComposerFromUi(event);
    });
    panel.querySelector(".dingtalk-reply-cancel")?.addEventListener("click", cancelTargetedReply);
    panel.querySelectorAll(".dingtalk-composer-tools .dingtalk-icon-btn").forEach((button) => {
      button.addEventListener("pointerdown", stopComposerPointer, true);
      button.addEventListener("mousedown", stopComposerPointer, true);
      button.addEventListener("click", handleComposerToolClick);
    });
    updateComposeSendState();
  }

  function officialEmojiPickerDependencies() {
    const owner = getEmberOwner();
    const menu = safeLookup(owner, "service:menu");
    const module = discourseRequire("discourse/components/emoji-picker/detached");
    const component = module?.default || module;
    if (!owner) throw new Error("无法连接 Discourse 应用容器");
    if (!menu || typeof menu.show !== "function") throw new Error("站点未提供官方表情菜单服务");
    if (!component) throw new Error("站点未加载官方表情组件");
    return { menu, component };
  }

  function officialEmojiMarkdown(emoji) {
    const code = String(emoji || "").trim().replace(/^:+|:+$/g, "");
    if (!/^[^\s:]+(?::t[1-6])?$/.test(code)) throw new Error("官方表情组件返回了无效表情代码");
    return `:${code}:`;
  }

  function closeOfficialEmojiPicker() {
    const menu = safeLookup(getEmberOwner(), "service:menu");
    if (typeof menu?.close !== "function") return;
    Promise.resolve(menu.close("emoji-picker")).catch((error) => {
      console.error("[linuxdo-dingtalk] failed to close official emoji picker", error);
    });
  }

  async function showOfficialEmojiPicker(trigger) {
    if (!(trigger instanceof Element)) throw new Error("找不到表情按钮");
    const { menu, component } = officialEmojiPickerDependencies();
    await menu.show(trigger, {
      identifier: "emoji-picker",
      groupIdentifier: "emoji-picker",
      component,
      modalForMobile: true,
      onShow: () => trigger.setAttribute("aria-expanded", "true"),
      onClose: () => trigger.setAttribute("aria-expanded", "false"),
      data: {
        context: "topic",
        didSelectEmoji: (emoji) => insertComposerInlineText(officialEmojiMarkdown(emoji))
      }
    });
  }

  function isPlainClick(event) {
    return !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0;
  }

  function consumeClick(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  function handleReplyReferenceClick(event, panel) {
    const reference = event.target.closest("a.dingtalk-reply-reference");
    if (!reference || !panel.contains(reference) || !isPlainClick(event)) return false;
    if (!focusRenderedReply(reference)) return false;
    consumeClick(event);
    return true;
  }

  function handleChatHeaderClick(event, panel) {
    if (event.target.closest(".dingtalk-topic-bookmark")) {
      consumeClick(event);
      openOriginalTopicBookmark();
      return true;
    }
    if (event.target.closest(".dingtalk-chat-refresh")) {
      if (chatState.topicId) loadTopic(chatState.topicId, true);
      return true;
    }
    if (event.target.closest(".dingtalk-chat-native")) {
      setViewMode("native");
      location.reload();
      return true;
    }
    const chip = event.target.closest("a.dingtalk-chat-chip");
    if (!chip || !panel.contains(chip) || !isPlainClick(event)) return false;
    consumeClick(event);
    navigateInApp(chip.getAttribute("href"));
    return true;
  }

  function handleMessageToolClick(event, panel) {
    const button = event.target.closest(".dingtalk-msg-tool");
    if (!button || !panel.contains(button)) return;
    const message = button.closest(".dingtalk-msg");
    if (!message) return;
    const action = button.dataset.action;
    if (action === "like") return toggleLike(Number(message.dataset.postId), button);
    consumeClick(event);
    if (action === "reply") return replyToPost(Number(message.dataset.postNumber));
    if (action === "bookmark") return openOriginalPostBookmark(message).catch(reportPostBookmarkError);
    if (action === "edit") return openEditPost(message, button);
  }

  function handleChatPanelClick(event, panel) {
    if (handleReplyReferenceClick(event, panel)) return;
    const previewImage = event.target.closest(".dingtalk-msg-bubble img");
    if (isPreviewableChatImage(previewImage)) {
      consumeClick(event);
      openImageViewer(previewImage);
      return;
    }
    if (handleChatHeaderClick(event, panel)) return;
    handleMessageToolClick(event, panel);
  }

  function handleChatImageKeydown(event) {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!isPreviewableChatImage(event.target)) return;
    event.preventDefault();
    openImageViewer(event.target);
  }

  function handleChatBodyScroll(panel) {
    if (chatState.pinningScroll) return;
    chatState.pinnedPost = 0;
    const body = panel.querySelector(".dingtalk-chat-body");
    if (body.scrollTop < 80) loadOlderPosts();
    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 120) loadNewerPosts();
    trackVisibleTopicPost();
  }

  function bindChatPanelEvents(panel) {
    panel.addEventListener("click", (event) => handleChatPanelClick(event, panel));
    panel.addEventListener("keydown", handleChatImageKeydown);
    panel.querySelector(".dingtalk-chat-body").addEventListener("scroll", () => handleChatBodyScroll(panel));
  }

  function renderChatEmpty() {
    closeEditDialog(true);
    ensureChatPanel();
    chatState.topicId = null;
    chatState.slug = "";
    chatState.postsByNumber = new Map();
    chatState.replyTotal = 0;
    setTopicBookmarkState(false);
    chatState.pinnedPost = 0;
    switchComposerTopic(null);
    const panel = document.querySelector(".dingtalk-chat-panel");
    if (panel) panel.dataset.empty = "1";
    const body = document.querySelector(".dingtalk-chat-body");
    if (!body || body.dataset.state === "empty") return;
    body.dataset.state = "empty";
    const title = document.querySelector(".dingtalk-chat-title");
    const sub = document.querySelector(".dingtalk-chat-sub");
    if (title) title.textContent = "";
    if (sub) sub.textContent = "";
    const count = document.querySelector(".dingtalk-chat-count");
    if (count) { count.style.display = "none"; count.textContent = ""; }
    const chips = document.querySelector(".dingtalk-chat-chips");
    if (chips) chips.innerHTML = "";
    const chatAvatar = document.querySelector(".dingtalk-chat-avatar");
    if (chatAvatar) chatAvatar.style.display = "none";
    syncUserCardElement(".dingtalk-chat-avatar", null);
    document.documentElement.classList.remove("dingtalk-members-open");
    document.querySelector(".dingtalk-member-panel")?.remove();
    const pinned = document.querySelector(".dingtalk-pinned-banner");
    if (pinned) pinned.style.display = "none";
    body.innerHTML = `
      <div class="dingtalk-chat-empty">
        ${ICONS.msg}
        <div>暂无消息</div>
      </div>`;
  }

  function renderChatError(message) {
    const body = document.querySelector(".dingtalk-chat-body");
    if (!body) return;
    body.innerHTML = `
      <div class="dingtalk-chat-error">
        ${ICONS.chat}
        <div>${escapeHtml(message)}</div>
        <button class="dingtalk-empty-btn" onclick="location.reload()">打开原生页面</button>
      </div>`;
  }

  const likedPosts = new Set();

  let highlightedReplyMessage = null;
  let replyHighlightTimer = null;

  function rememberChatPosts(posts) {
    if (!Array.isArray(posts) || !posts.length) return;
    const next = new Map(chatState.postsByNumber);
    for (const post of posts) {
      const number = postNumberOf(post);
      if (number) next.set(number, post);
    }
    chatState.postsByNumber = next;
  }

  function replyPreviewText(post) {
    if (!post) return "点击查看原消息";
    const container = document.createElement("div");
    container.innerHTML = String(post.cooked || "");
    const text = String(container.textContent || "").replace(/\s+/g, " ").trim();
    if (text) {
      const characters = [...text];
      return characters.length > REPLY_PREVIEW_LENGTH
        ? `${characters.slice(0, REPLY_PREVIEW_LENGTH).join("")}…`
        : text;
    }
    if (container.querySelector("img")) return "[图片]";
    if (container.querySelector(".attachment, a[href]")) return "[附件或链接]";
    return "查看原消息";
  }

  function replyPostHref(postNumber) {
    const topicId = Number(chatState.topicId) || 0;
    const slug = chatState.slug || topicRouteFromPath(location.pathname).slug;
    if (!topicId) return `#post_${Number(postNumber)}`;
    return slug
      ? `/t/${encodeURIComponent(slug)}/${topicId}/${Number(postNumber)}`
      : `/t/${topicId}/${Number(postNumber)}`;
  }

  function replyReferenceInfo(post) {
    const number = Number(post?.reply_to_post_number) || 0;
    if (!number || number === postNumberOf(post)) return null;
    const target = chatState.postsByNumber.get(number) || null;
    const user = { ...(target || {}), ...(post.reply_to_user || {}) };
    return Object.freeze({
      number,
      name: userDisplayName(user, `消息 #${number}`),
      preview: replyPreviewText(target),
      href: replyPostHref(number)
    });
  }

  function replyReferenceHtml(post) {
    const info = replyReferenceInfo(post);
    if (!info) return "";
    const label = `回复 ${info.name} · #${info.number}`;
    const title = `${label}：${info.preview}`;
    return `<a class="dingtalk-reply-reference" href="${escapeHtml(info.href)}"` +
      ` data-reply-post-number="${info.number}" title="${escapeHtml(title)}"` +
      ` aria-label="${escapeHtml(title)}">${ICONS.reply}` +
      `<span class="dingtalk-reply-reference-label">${escapeHtml(label)}</span>` +
      `<span class="dingtalk-reply-reference-preview">${escapeHtml(info.preview)}</span></a>`;
  }

  function syncRenderedReplyReferences(posts, body) {
    for (const post of posts) {
      const number = postNumberOf(post);
      const message = body.querySelector(`.dingtalk-msg[data-post-number="${number}"]`);
      if (!message) continue;
      const current = message.querySelector(".dingtalk-reply-reference");
      const html = replyReferenceHtml(post);
      if (!html) {
        current?.remove();
      } else if (current) {
        current.outerHTML = html;
      } else {
        message.querySelector(".dingtalk-msg-bubble")?.insertAdjacentHTML("beforebegin", html);
      }
    }
  }

  function focusRenderedReply(reference) {
    const number = Number(reference?.dataset.replyPostNumber) || 0;
    const message = document.querySelector(`.dingtalk-msg[data-post-number="${number}"]`);
    if (!message) return false;
    clearTimeout(replyHighlightTimer);
    highlightedReplyMessage?.classList.remove("is-reply-target");
    highlightedReplyMessage = message;
    message.classList.add("is-reply-target");
    message.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
    replyHighlightTimer = setTimeout(() => {
      message.classList.remove("is-reply-target");
      if (highlightedReplyMessage === message) highlightedReplyMessage = null;
    }, REPLY_HIGHLIGHT_DURATION_MS);
    return true;
  }

  function bubbleHtml(post, myName) {
    const me = isMyPost(post, myName);
    const side = me ? "me" : "other";
    const displayName = userDisplayName(post, post.username || "?");
    let avatar;
    let avatarBg = avatarColor(displayName);
    if (isMaskAvatar()) {
      avatar = escapeHtml(avatarLetter(displayName));
    } else if (post.avatar_template) {
      avatar = `<img src="${escapeHtml(fullAvatarUrl(post.avatar_template))}" alt="" loading="lazy">`;
      avatarBg = "transparent";
    } else {
      avatar = escapeHtml(avatarLetter(displayName));
    }
    const liked = post.id && likedPosts.has(post.id) ? " liked" : "";
    const isBookmarked = booleanFlag(post.bookmarked) || Boolean(post.bookmark_id);
    const bookmarkClass = isBookmarked ? " bookmarked" : "";
    const bookmarkLabel = isBookmarked ? "编辑楼层书签" : "收藏本楼层";
    const bookmarkButton = post.id
      ? `<button type="button" class="dingtalk-msg-tool${bookmarkClass}" data-action="bookmark" title="${bookmarkLabel}" aria-label="${bookmarkLabel}" aria-pressed="${isBookmarked}">${ICONS.bookmark}</button>`
      : "";
    const editButton = me && (post.id || post.post_number)
      ? `<button type="button" class="dingtalk-msg-tool" data-action="edit" title="编辑">${ICONS.edit}</button>`
      : "";
    return `
      <div class="dingtalk-msg dingtalk-msg-${side}" data-post-number="${post.post_number}"${post.id ? ` data-post-id="${post.id}"` : ""}${me ? ' data-mine="1"' : ""}>
        <span class="dingtalk-msg-avatar" style="background:${avatarBg}"${userCardAttributes(post)}>${avatar}</span>
        <div class="dingtalk-msg-content">
          <span class="dingtalk-msg-name">${escapeHtml(displayName)}</span>
          ${replyReferenceHtml(post)}
          <div class="dingtalk-msg-bubble">${post.cooked || ""}</div>
          <span class="dingtalk-msg-meta">
            <span>#${post.post_number}</span>
            <span>${escapeHtml(formatTime(post.created_at))}</span>
          </span>
          <div class="dingtalk-msg-tools">
            <button type="button" class="dingtalk-msg-tool${liked}" data-action="like" title="点赞">${ICONS.like}</button>
            <button type="button" class="dingtalk-msg-tool" data-action="reply" title="回复">${ICONS.reply}</button>
            ${bookmarkButton}
            ${editButton}
          </div>
        </div>
      </div>`;
  }

  function csrfToken() {
    const meta = document.querySelector("meta[name='csrf-token']");
    if (meta?.content) return meta.content;
    const session = safeLookup(getEmberOwner(), "service:session");
    return session?.csrfToken || session?.get?.("csrfToken") || "";
  }

  function bridgeHeaders(contentType) {
    const headers = { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" };
    const token = csrfToken();
    if (token) headers["X-CSRF-Token"] = token;
    if (contentType) headers["Content-Type"] = contentType;
    return headers;
  }

  async function responsePayload(response) {
    if (typeof response?.text !== "function") {
      return typeof response?.json === "function" ? response.json() : null;
    }
    const text = await response.text();
    if (!text) return null;
    try { return JSON.parse(text); } catch { return { raw: text }; }
  }

  function payloadError(payload, fallback) {
    const errors = payload?.errors || payload?.error;
    if (Array.isArray(errors) && errors.length) return errors.join("；");
    if (typeof errors === "string" && errors.trim()) return errors.trim();
    if (typeof payload?.message === "string" && payload.message.trim()) return payload.message.trim();
    if (typeof payload?.raw === "string" && payload.raw.trim()) {
      return payload.raw.replace(/\s+/g, " ").trim().slice(0, COMPOSER_ERROR_PREVIEW_LENGTH);
    }
    return fallback;
  }

  function responseStatus(error) {
    return Number(error?.status) || 0;
  }

  function markResponseError(error, status) {
    error.status = Number(status) || 0;
    return error;
  }

  function retryableEndpointError(error) {
    return error instanceof TypeError || Boolean(error?.retryable) ||
      RETRYABLE_ENDPOINT_STATUS.has(responseStatus(error));
  }

  function postFromPayload(payload) {
    const post = payload?.post || payload?.created_post || payload;
    return post && typeof post === "object" ? post : null;
  }

  function submittedPostFromPayload(payload) {
    const post = postFromPayload(payload);
    if (!post) return null;
    const id = Number(post.id || post.post_id);
    const number = Number(post.post_number || post.postNumber);
    return id > 0 || number > 0 ? post : null;
  }

  async function fetchEditablePost(postId) {
    const response = await fetch(`/posts/${encodeURIComponent(postId)}.json`, {
      credentials: "same-origin",
      headers: bridgeHeaders()
    });
    const payload = await responsePayload(response);
    if (!response.ok) {
      throw new Error(payloadError(payload, `读取原文失败（HTTP ${response.status}）`));
    }
    const post = postFromPayload(payload);
    if (!post || typeof post.raw !== "string") throw new Error("站点未返回可编辑原文");
    return post;
  }

  async function resolveEditablePost(postId, postNumber) {
    let resolvedId = Number(postId) || 0;
    if (!resolvedId) {
      const topicId = Number(chatState.topicId);
      if (!topicId || !postNumber) throw new Error("无法确定待编辑消息");
      const payload = await api(`/t/${encodeURIComponent(topicId)}/${encodeURIComponent(postNumber)}.json`, {
        cache: "no-store"
      });
      const posts = payload?.post_stream?.posts || payload?.posts || [];
      const target = posts.find((post) => Number(post?.post_number) === Number(postNumber));
      resolvedId = Number(target?.id) || 0;
    }
    if (!resolvedId) throw new Error(`无法解析消息 #${postNumber} 的帖子 ID`);
    return { postId: resolvedId, post: await fetchEditablePost(resolvedId) };
  }

  async function updateEditablePost(postId, raw) {
    const response = await fetch(`/posts/${encodeURIComponent(postId)}`, {
      method: "PUT",
      credentials: "same-origin",
      headers: bridgeHeaders("application/json; charset=UTF-8"),
      body: JSON.stringify({ post: { raw } })
    });
    const payload = await responsePayload(response);
    if (!response.ok) {
      throw new Error(payloadError(payload, `保存编辑失败（HTTP ${response.status}）`));
    }
    const post = postFromPayload(payload);
    if (!post) throw new Error("站点未返回编辑结果");
    return post;
  }

  function applyEditedPost(postId, post) {
    if (typeof post?.cooked !== "string") return false;
    const message = document.querySelector(`.dingtalk-msg[data-post-id="${Number(postId)}"]`);
    const bubble = message?.querySelector(".dingtalk-msg-bubble");
    if (!message || !bubble) return false;
    bubble.innerHTML = post.cooked;
    hydrateChatImages(message);
    return true;
  }

  async function openEditPost(message, trigger) {
    const postId = Number(message?.dataset.postId) || 0;
    const postNumber = Number(message?.dataset.postNumber);
    if (!postNumber || message?.dataset.mine !== "1") {
      setComposeStatus("当前消息不可编辑", "error", false);
      return;
    }
    const dialog = ensureEditDialog();
    const { input, title } = editUi();
    const requestSerial = ++editState.requestSerial;
    Object.assign(editState, {
      postId: postId || null,
      postNumber,
      loading: true,
      saving: false,
      uploading: false,
      trigger
    });
    dialog.hidden = false;
    title.textContent = `编辑消息 #${postNumber}`;
    input.value = "";
    input.disabled = true;
    setEditStatus("正在读取消息原文…", "busy");
    updateEditSaveState();
    try {
      const resolved = await resolveEditablePost(postId, postNumber);
      if (requestSerial !== editState.requestSerial) return;
      editState.postId = resolved.postId;
      message.dataset.postId = String(resolved.postId);
      input.value = resolved.post.raw;
      input.disabled = false;
      editState.loading = false;
      setEditStatus("支持粘贴截图 · Ctrl / ⌘ + Enter 保存");
      updateEditSaveState();
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    } catch (error) {
      if (requestSerial !== editState.requestSerial) return;
      editState.loading = false;
      input.disabled = false;
      setEditStatus(error instanceof Error ? error.message : String(error), "error");
      updateEditSaveState();
      console.error("[linuxdo-dingtalk] failed to load editable post", error);
    }
  }

  async function submitEditedPost() {
    const { dialog, input } = editUi();
    const raw = input?.value || "";
    if (!dialog || dialog.hidden || !editState.postId || editState.loading || editState.saving || editState.uploading) return;
    if (!raw.trim()) {
      setEditStatus("消息内容不能为空", "error");
      return;
    }
    const postId = editState.postId;
    const requestSerial = editState.requestSerial;
    editState.saving = true;
    input.disabled = true;
    setEditStatus("正在保存…", "busy");
    updateEditSaveState();
    try {
      let post = await updateEditablePost(postId, raw);
      if (requestSerial !== editState.requestSerial) return;
      if (!applyEditedPost(postId, post)) {
        post = await fetchEditablePost(postId);
        if (requestSerial !== editState.requestSerial) return;
        if (!applyEditedPost(postId, post)) throw new Error("站点未返回更新后的消息内容");
      }
      setComposeStatus("消息已编辑", "success", false);
      closeEditDialog(true);
    } catch (error) {
      if (requestSerial !== editState.requestSerial) return;
      editState.saving = false;
      input.disabled = false;
      setEditStatus(error instanceof Error ? error.message : String(error), "error");
      updateEditSaveState();
      input.focus({ preventScroll: true });
      console.error("[linuxdo-dingtalk] failed to edit post", error);
    }
  }

  async function submitReplyViaApi(raw, replyToPostNumber) {
    const body = { raw, topic_id: Number(chatState.topicId) };
    if (replyToPostNumber) body.reply_to_post_number = Number(replyToPostNumber);
    let lastError = null;
    for (const endpoint of POST_ENDPOINTS) {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          credentials: "same-origin",
          headers: bridgeHeaders("application/json; charset=UTF-8"),
          body: JSON.stringify(body)
        });
        const payload = await responsePayload(response);
        if (!response.ok) {
          lastError = markResponseError(new Error(payloadError(payload, `HTTP ${response.status}`)), response.status);
          if (RETRYABLE_ENDPOINT_STATUS.has(response.status)) continue;
          throw lastError;
        }
        const post = submittedPostFromPayload(payload);
        if (post) return post;
        lastError = new Error(payloadError(payload, "站点未确认回复"));
        lastError.retryable = true;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (!retryableEndpointError(error)) throw lastError;
      }
    }
    throw lastError || new Error("回复接口不可用");
  }

  function imageFile(file) {
    if (!file) return false;
    if (String(file.type || "").toLowerCase().startsWith("image/")) return true;
    return /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i.test(String(file.name || ""));
  }

  function uploadPayload(payload) {
    const first = Array.isArray(payload?.uploads) ? payload.uploads[0] : null;
    return payload?.upload || first || payload;
  }

  function uploadedImageUrl(payload) {
    const upload = uploadPayload(payload);
    const value = upload?.short_url || upload?.url || upload?.thumbnail_url;
    if (/^upload:\/\//i.test(String(value || ""))) return String(value);
    return normalizePreviewImageUrl(value);
  }

  function markdownImageUrl(url) {
    return String(url || "").replace(/[\\()]/g, (char) => `\\${char}`);
  }

  function uploadedImageMarkdown(payload, file) {
    const upload = uploadPayload(payload);
    const url = uploadedImageUrl(upload);
    if (!url) throw new Error("站点未返回图片地址");
    const rawLabel = String(upload?.original_filename || file?.name || "图片");
    const label = rawLabel.replace(/\.[^.]+$/, "").replace(/[\[\]\\|]/g, "_");
    const width = Number(upload?.thumbnail_width || upload?.width) || 0;
    const height = Number(upload?.thumbnail_height || upload?.height) || 0;
    const dimensions = width > 0 && height > 0 ? `|${width}x${height}` : "";
    return `![${label}${dimensions}](${markdownImageUrl(url)})`;
  }

  async function uploadImageFile(file) {
    let lastError = null;
    for (const endpoint of UPLOAD_ENDPOINTS) {
      const form = new FormData();
      form.append("file", file, file.name || "image");
      // 原生 composer 使用 composer 类型；type 仅供旧版 Discourse 兼容读取。
      form.append("upload_type", "composer");
      form.append("type", "composer");
      form.append("synchronous", "true");
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          credentials: "same-origin",
          headers: bridgeHeaders(),
          body: form
        });
        const payload = await responsePayload(response);
        if (!response.ok) {
          lastError = markResponseError(new Error(payloadError(payload, `HTTP ${response.status}`)), response.status);
          if (RETRYABLE_ENDPOINT_STATUS.has(response.status)) continue;
          throw lastError;
        }
        if (uploadedImageUrl(payload)) return payload;
        lastError = new Error("站点未返回图片地址");
        lastError.retryable = true;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (!retryableEndpointError(error)) throw lastError;
      }
    }
    throw lastError || new Error("图片上传接口不可用");
  }

  function textareaSelection(input) {
    const fallback = input?.value.length || 0;
    const start = Number.isInteger(input?.selectionStart) ? input.selectionStart : fallback;
    const end = Number.isInteger(input?.selectionEnd) ? input.selectionEnd : start;
    return Object.freeze({ start, end });
  }

  function insertTextareaBlock(input, text, selection = textareaSelection(input)) {
    if (!input || !text) return;
    const limit = input.value.length;
    const start = Math.max(0, Math.min(selection.start, limit));
    const end = Math.max(start, Math.min(selection.end, limit));
    const before = input.value.slice(0, start);
    const after = input.value.slice(end);
    const prefix = before && !/[\n ]$/.test(before) ? "\n" : "";
    const suffix = after && !/^[\n ]/.test(after) ? "\n" : "";
    input.value = `${before}${prefix}${text}${suffix}${after}`;
    const caret = (before + prefix + text + suffix).length;
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus({ preventScroll: true });
  }

  function insertComposerInlineText(text) {
    const input = composeUi().input;
    if (!input || !text) return;
    const start = Number.isInteger(input.selectionStart) ? input.selectionStart : input.value.length;
    const end = Number.isInteger(input.selectionEnd) ? input.selectionEnd : start;
    input.setRangeText(text, start, end, "end");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus({ preventScroll: true });
  }

  function insertComposerText(text) {
    insertTextareaBlock(composeUi().input, text);
  }

  async function uploadComposerFiles(files) {
    const selected = [...(files || [])];
    const images = selected.filter(imageFile);
    if (!selected.length) return;
    if (composerBridgeState.uploading) {
      setComposeStatus("已有图片正在上传，请等待完成后重试", "error", false);
      return;
    }
    if (!images.length) {
      setComposeStatus("请选择图片文件", "error", false);
      return;
    }
    composerBridgeState.uploading = true;
    updateComposeSendState();
    try {
      const markdown = [];
      for (const file of images) {
        setComposeStatus(`正在上传 ${file.name || "图片"}…`, "busy", true);
        const payload = await uploadImageFile(file);
        markdown.push(uploadedImageMarkdown(payload, file));
      }
      insertComposerText(markdown.join("\n"));
      setComposeStatus(`已添加 ${markdown.length} 张图片`, "success", false);
    } catch (error) {
      reportComposerError(error, "上传");
    } finally {
      composerBridgeState.uploading = false;
      updateComposeSendState();
    }
  }

  async function uploadEditImages(files, selection) {
    const images = [...(files || [])].filter(imageFile);
    if (!images.length) return;
    if (editState.uploading) {
      setEditStatus("已有图片正在上传，请等待完成后重试", "error");
      return;
    }
    const { dialog, input } = editUi();
    if (!dialog || dialog.hidden || !input || editState.loading || editState.saving) {
      setEditStatus("当前无法上传图片", "error");
      return;
    }
    const requestSerial = editState.requestSerial;
    editState.uploading = true;
    input.disabled = true;
    updateEditSaveState();
    try {
      const markdown = [];
      for (const file of images) {
        setEditStatus(`正在上传 ${file.name || "剪贴板图片"}…`, "busy");
        const payload = await uploadImageFile(file);
        if (requestSerial !== editState.requestSerial) return;
        markdown.push(uploadedImageMarkdown(payload, file));
      }
      insertTextareaBlock(input, markdown.join("\n"), selection);
      setEditStatus(`已插入 ${markdown.length} 张图片，保存后生效`, "success");
    } catch (error) {
      if (requestSerial !== editState.requestSerial) return;
      const message = error instanceof Error ? error.message : String(error);
      setEditStatus(`图片上传失败：${message}`, "error");
      console.error("[linuxdo-dingtalk] failed to upload edit image", error);
    } finally {
      if (requestSerial === editState.requestSerial) {
        editState.uploading = false;
        input.disabled = false;
        updateEditSaveState();
        input.focus({ preventScroll: true });
      }
    }
  }

  function handleComposerFileChange(event) {
    event.preventDefault();
    event.stopPropagation();
    uploadComposerFiles(event.target.files);
    event.target.value = "";
  }

  function transferImages(event) {
    const transfer = event.clipboardData || event.dataTransfer;
    const files = [...(transfer?.files || [])];
    // Chromium 会同时在 files 和 items 中暴露同一张剪贴板图片，且两者不是同一个 File 实例。
    if (files.length) return files.filter(imageFile);
    const itemFiles = [...(event.clipboardData?.items || [])]
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile?.())
      .filter(Boolean);
    return itemFiles.filter(imageFile);
  }

  function handleComposerPaste(event) {
    const files = transferImages(event);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    uploadComposerFiles(files);
  }

  function handleEditPaste(event) {
    const files = transferImages(event);
    if (!files.length) return;
    const selection = textareaSelection(event.currentTarget);
    event.preventDefault();
    event.stopPropagation();
    uploadEditImages(files, selection);
  }

  function handleComposerDrop(event) {
    const files = transferImages(event);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    uploadComposerFiles(files);
  }

  function stopComposerPointer(event) {
    event.stopPropagation();
  }

  function handleComposerToolClick(event) {
    event.preventDefault();
    event.stopPropagation();
    const button = event.currentTarget;
    const action = button?.dataset.composerAction;
    const panel = button?.closest(".dingtalk-chat-panel");
    const input = panel?.querySelector(".dingtalk-chat-compose");
    if (action === "emoji") {
      showOfficialEmojiPicker(button).catch((error) => reportComposerError(error, "打开表情面板"));
      return;
    }
    closeOfficialEmojiPicker();
    if (action === "pic" || action === "folder") panel?.querySelector(".dingtalk-image-input")?.click();
    else if (input) input.focus({ preventScroll: true });
  }

  async function toggleLike(postId, btn) {
    if (!postId) return;
    const wasLiked = likedPosts.has(postId);
    // 乐观更新，失败回滚
    if (wasLiked) likedPosts.delete(postId); else likedPosts.add(postId);
    btn.classList.toggle("liked", !wasLiked);
    try {
      const resp = await fetch(
        wasLiked ? `/post_actions/${postId}?post_action_type_id=2` : "/post_actions",
        wasLiked
          ? {
              method: "DELETE",
              credentials: "same-origin",
              headers: { "X-CSRF-Token": csrfToken(), "X-Requested-With": "XMLHttpRequest" }
            }
          : {
              method: "POST",
              credentials: "same-origin",
              headers: {
                "X-CSRF-Token": csrfToken(),
                "X-Requested-With": "XMLHttpRequest",
                "Content-Type": "application/x-www-form-urlencoded"
              },
              body: `id=${postId}&post_action_type_id=2`
            }
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    } catch {
      if (wasLiked) likedPosts.add(postId); else likedPosts.delete(postId);
      btn.classList.toggle("liked", wasLiked);
    }
  }

  function discourseRequire(moduleId) {
    try {
      if (typeof window.require === "function") return window.require(moduleId);
    } catch { /* module missing */ }
    return null;
  }

  function safeLookup(owner, key) {
    if (!owner || typeof owner.lookup !== "function") return null;
    try {
      return owner.lookup(key);
    } catch {
      return null;
    }
  }

  function getEmberOwner() {
    try {
      if (window.Discourse?.__container__) return window.Discourse.__container__;

      // Ember.Namespace 反查 Discourse 应用
      const Ember = window.Ember;
      const namespaces = Ember?.Namespace?.NAMESPACES;
      if (Array.isArray(namespaces)) {
        const app = namespaces.find((n) =>
          n && (n.name === "Discourse" || n.modulePrefix === "discourse" || n.NAMESPACE === "Discourse")
        );
        if (app?.__container__) return app.__container__;
        if (typeof app?.lookup === "function") return app;
      }

      const mod =
        discourseRequire("discourse-common/lib/get-owner") ||
        discourseRequire("discourse/lib/get-owner");
      if (mod) {
        const owner =
          (typeof mod.getOwnerWithFallback === "function" && mod.getOwnerWithFallback(window.Discourse)) ||
          (typeof mod.getOwner === "function" && mod.getOwner(window.Discourse)) ||
          null;
        if (owner) return owner;
      }

      try {
        const appMod = discourseRequire("discourse/app");
        const app = appMod?.default || appMod;
        if (app?.__container__) return app.__container__;
        if (typeof app?.lookup === "function") return app;
      } catch { /* ignore */ }
    } catch (err) {
      console.warn("[linuxdo-dingtalk] getEmberOwner failed", err);
    }
    return null;
  }

  function getComposerService(owner) {
    return safeLookup(owner, "service:composer") || safeLookup(owner, "controller:composer");
  }

  function getTopicModel(owner) {
    const topicController = safeLookup(owner, "controller:topic");
    if (!topicController) return null;
    try {
      return topicController.get?.("model") || topicController.model || null;
    } catch {
      return null;
    }
  }

  function syncUserCardElement(selector, user) {
    const element = document.querySelector(selector);
    if (!element) return;
    for (const attribute of ["data-user-card", "role", "tabindex", "aria-label", "title"]) {
      element.removeAttribute(attribute);
    }
    const identity = userCardIdentity(user);
    if (!identity) return;
    element.dataset.userCard = identity.username;
    element.setAttribute("role", "button");
    element.tabIndex = 0;
    element.setAttribute("aria-label", identity.label);
    element.title = identity.label;
  }

  function openOriginalUserCard(trigger, event) {
    const username = String(trigger?.dataset?.userCard || "").trim();
    if (!username) throw new Error("用户头像缺少 data-user-card");
    const appEvents = safeLookup(getEmberOwner(), "service:app-events");
    if (typeof appEvents?.trigger !== "function") {
      throw new Error("无法连接 Discourse 原生用户卡事件服务");
    }
    appEvents.trigger("topic-header:trigger-user-card", username, trigger, event);
  }

  function userCardTriggerForEvent(event) {
    if (!(event.target instanceof Element)) return null;
    const trigger = event.target.closest("[data-user-card]");
    return trigger && event.currentTarget.contains(trigger) ? trigger : null;
  }

  function handleUserCardClick(event) {
    if (event.button !== 0) return;
    const trigger = userCardTriggerForEvent(event);
    if (!trigger) return;
    event.preventDefault();
    event.stopPropagation();
    openOriginalUserCard(trigger, event);
  }

  function handleUserCardKeydown(event) {
    if (event.key !== "Enter" && event.key !== " ") return;
    const trigger = userCardTriggerForEvent(event);
    if (!trigger) return;
    event.preventDefault();
    event.stopPropagation();
    openOriginalUserCard(trigger, event);
  }

  function bindUserCardEvents(root) {
    if (!root || root.dataset.userCardBound === "1") return;
    root.dataset.userCardBound = "1";
    root.addEventListener("click", handleUserCardClick);
    root.addEventListener("keydown", handleUserCardKeydown);
  }

  function topicBookmarkFrom(data) {
    const bookmarks = Array.isArray(data?.bookmarks) ? data.bookmarks : [];
    return bookmarks.find((bookmark) => bookmark?.bookmarkable_type === "Topic") || null;
  }

  function setTopicBookmarkState(bookmarked) {
    chatState.topicBookmarked = Boolean(bookmarked);
    const button = document.querySelector(".dingtalk-topic-bookmark");
    if (!button) return;
    const active = chatState.topicBookmarked;
    const label = active ? "编辑话题书签" : "收藏话题";
    button.classList.toggle("is-bookmarked", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  function handleBookmarksChanged(data, attachedTo) {
    if (attachedTo?.target === "topic") {
      if (Number(attachedTo.targetId) === Number(chatState.topicId)) {
        setTopicBookmarkState(Boolean(data));
      }
      return;
    }
    if (attachedTo?.target === "post") {
      setPostBookmarkState(Number(attachedTo.targetId), Boolean(data));
    }
  }

  const bookmarkEventTarget = Object.freeze({ changed: handleBookmarksChanged });
  let bookmarkEventsService = null;

  function bindBookmarkEvents() {
    const appEvents = safeLookup(getEmberOwner(), "service:app-events");
    if (typeof appEvents?.on !== "function") return false;
    if (bookmarkEventsService === appEvents) return true;
    bookmarkEventsService?.off?.("bookmarks:changed", bookmarkEventTarget, "changed");
    appEvents.on("bookmarks:changed", bookmarkEventTarget, "changed");
    bookmarkEventsService = appEvents;
    return true;
  }

  function originalTopicBookmarkModel(owner, model) {
    const bookmarks = Array.isArray(model?.bookmarks) ? model.bookmarks : [];
    const existing = bookmarks.find((bookmark) => bookmark?.bookmarkable_type === "Topic");
    if (existing) return existing;
    const currentUser = safeLookup(owner, "service:current-user");
    const bookmarkApi = safeLookup(owner, "service:bookmark-api");
    if (!currentUser) throw new Error("登录后才能收藏话题");
    if (typeof bookmarkApi?.buildNewBookmark !== "function") {
      throw new Error("站点未加载 Discourse 原生书签服务");
    }
    return bookmarkApi.buildNewBookmark("Topic", model.id);
  }

  function openOriginalTopicBookmark() {
    const owner = getEmberOwner();
    const controller = safeLookup(owner, "controller:topic");
    const model = getTopicModel(owner);
    const modelId = Number(model?.get?.("id") ?? model?.id);
    if (!controller || typeof controller._modifyTopicBookmark !== "function") {
      throw new Error("无法连接 Discourse 原生话题书签控制器");
    }
    if (modelId !== Number(chatState.topicId)) {
      throw new Error(`原生话题模型 ${modelId || "未知"} 与当前话题 ${chatState.topicId} 不一致`);
    }
    if (!bindBookmarkEvents()) throw new Error("无法监听 Discourse 原生书签状态");
    return controller._modifyTopicBookmark(originalTopicBookmarkModel(owner, model));
  }

  function setPostBookmarkState(postId, bookmarked) {
    if (!Number.isInteger(postId) || postId <= 0) return;
    const message = document.querySelector(`.dingtalk-msg[data-post-id="${postId}"]`);
    const button = message?.querySelector('[data-action="bookmark"]');
    if (!button) return;
    const active = Boolean(bookmarked);
    const label = active ? "编辑楼层书签" : "收藏本楼层";
    button.classList.toggle("bookmarked", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  async function resolveOriginalPostModel(model, postId, postNumber) {
    const loaded = findLoadedPost(model, postNumber);
    const post = loaded || await model?.postById?.(postId);
    const resolvedId = Number(post?.get?.("id") ?? post?.id);
    if (!post || resolvedId !== postId) {
      throw new Error(`无法载入楼层 #${postNumber} 的原生帖子模型`);
    }
    return post;
  }

  async function openOriginalPostBookmark(message) {
    const postId = Number(message?.dataset?.postId);
    const postNumber = Number(message?.dataset?.postNumber);
    const topicId = Number(chatState.topicId);
    if (!postId || !postNumber || !topicId) throw new Error("无法确定待收藏楼层");
    const owner = getEmberOwner();
    const controller = safeLookup(owner, "controller:topic");
    const model = getTopicModel(owner);
    const modelId = Number(model?.get?.("id") ?? model?.id);
    if (typeof controller?.toggleBookmark !== "function") {
      throw new Error("无法连接 Discourse 原生楼层书签控制器");
    }
    if (modelId !== topicId) throw new Error("原生话题模型与当前话题不一致");
    if (!bindBookmarkEvents()) throw new Error("无法监听 Discourse 原生书签状态");
    const post = await resolveOriginalPostModel(model, postId, postNumber);
    if (Number(chatState.topicId) !== topicId) throw new Error("话题已切换，请重新收藏");
    return controller.toggleBookmark(post);
  }

  function reportPostBookmarkError(error) {
    const message = error instanceof Error ? error.message : String(error || "未知错误");
    console.error("[linuxdo-dingtalk] post bookmark bridge failed", error);
    setComposeStatus(`打开楼层书签失败：${message}`, "error", true);
  }

  function findLoadedPost(topic, postNumber) {
    if (!topic || !postNumber) return null;
    try {
      const stream = topic.get?.("postStream") || topic.postStream;
      const posts = stream?.get?.("posts") || stream?.posts || [];
      return [...posts].find((p) =>
        Number(p?.get?.("post_number") ?? p?.post_number) === Number(postNumber)
      ) || null;
    } catch { /* ignore */ }
    return null;
  }

  function getOpenComposerModel() {
    const owner = getEmberOwner();
    const composer = owner ? getComposerService(owner) : null;
    if (!composer) return null;
    return composer.model || composer.get?.("model") || null;
  }

  function retargetOpenNativeComposer(postNumber) {
    const model = getOpenComposerModel();
    if (!model) return false;
    const requestedPost = Number(postNumber) || null;
    const topic = getTopicModel(getEmberOwner());
    const post = requestedPost ? findLoadedPost(topic, requestedPost) : null;
    if (requestedPost && !post) {
      throw new Error(`目标楼层 #${requestedPost} 尚未载入原生帖子流`);
    }
    if (typeof model.set === "function") model.set("post", post);
    else model.post = post;
    if (!requestedPost && typeof model.setReplyTo === "function") {
      model.setReplyTo(null, null);
    }
    return true;
  }

  function isComposerOpen() {
    const el = document.querySelector("#reply-control");
    return !!(el && (el.classList.contains("open") || el.classList.contains("fullscreen") || el.classList.contains("edit-title")));
  }

  function composeUi() {
    return {
      input: document.querySelector("textarea.dingtalk-chat-compose"),
      send: document.querySelector(".dingtalk-send-btn"),
      status: document.querySelector(".dingtalk-compose-status"),
      target: document.querySelector(".dingtalk-reply-target")
    };
  }

  function updateComposeSendState() {
    const { input, send } = composeUi();
    if (!input || !send) return;
    send.disabled = composerBridgeState.submitting || composerBridgeState.uploading || !input.value.trim();
  }

  function setComposeStatus(message, kind, persistent) {
    const { status } = composeUi();
    if (!status) return;
    clearTimeout(setComposeStatus._timer);
    status.textContent = message || "";
    status.className = `dingtalk-compose-status${kind ? ` ${kind}` : ""}`;
    if (!message || persistent) return;
    setComposeStatus._timer = setTimeout(() => {
      status.textContent = "";
      status.className = "dingtalk-compose-status";
    }, COMPOSER_STATUS_DURATION_MS);
  }

  function flashComposeHint(message, kind) {
    setComposeStatus(message, kind, false);
  }

  function reportComposerError(error, action = "回复") {
    const message = error instanceof Error ? error.message : String(error || "未知错误");
    console.error("[linuxdo-dingtalk] composer bridge failed", error);
    setComposeStatus(`${action}失败：${message}`, "error", true);
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function nativeComposerTextarea() {
    if (!isComposerOpen()) return null;
    return document.querySelector(NATIVE_COMPOSER_TEXTAREA);
  }

  function nativeComposerMatchesTopic(topicId) {
    const model = getOpenComposerModel();
    if (!model) return true;
    const modelTopicId = model.get?.("topic.id") ?? model.get?.("topic_id") ??
      model.topic?.id ?? model.topic_id;
    const normalized = Number(modelTopicId?.id ?? modelTopicId);
    return !Number.isFinite(normalized) || normalized === Number(topicId);
  }

  function waitForNativeComposer(topicId) {
    const readyTextarea = () => {
      const textarea = nativeComposerTextarea();
      return textarea && nativeComposerMatchesTopic(topicId) ? textarea : null;
    };
    const existing = readyTextarea();
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const interval = setInterval(() => {
        const textarea = readyTextarea();
        if (!textarea) return;
        clearTimeout(timer);
        clearInterval(interval);
        resolve(textarea);
      }, COMPOSER_POLL_INTERVAL_MS);
      const timer = setTimeout(() => {
        clearInterval(interval);
        reject(new Error("原生回复引擎未在规定时间内就绪"));
      }, COMPOSER_READY_TIMEOUT_MS);
    });
  }

  function setNativeComposerValue(value, options = {}) {
    const textarea = nativeComposerTextarea();
    if (!textarea) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    if (!setter) throw new Error("无法连接原生回复输入框");
    const changed = textarea.value !== value;
    if (changed) setter.call(textarea, value);
    if (options.notify !== true) return changed;
    const model = getOpenComposerModel();
    if (typeof model?.set === "function") model.set("reply", value);
    else if (model && "reply" in model) model.reply = value;
    if (options.emitInput !== false) {
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return changed;
  }

  function storeComposerDraft(value) {
    const topicId = composerBridgeState.topicId;
    if (!topicId) return;
    composerBridgeState.drafts.set(topicId, value);
  }

  function syncFromNativeComposer(textarea) {
    const { input } = composeUi();
    if (!input) return;
    if (input.value) {
      setNativeComposerValue(input.value);
    } else if (textarea.value) {
      input.value = textarea.value;
      storeComposerDraft(input.value);
    }
    updateComposeSendState();
  }

  function bindNativeComposerInput(textarea) {
    if (textarea.dataset.dingtalkBridgeBound === "1") return;
    textarea.dataset.dingtalkBridgeBound = "1";
    textarea.addEventListener("input", () => {
      const { input } = composeUi();
      if (!input || input.value === textarea.value) return;
      input.value = textarea.value;
      storeComposerDraft(input.value);
      updateComposeSendState();
    });
  }

  function clearNativeComposerDraft() {
    if (!nativeComposerTextarea()) return;
    setNativeComposerValue("", { notify: true, emitInput: false });
  }

  function connectNativeComposer(postNumber) {
    const requestedPost = Number(postNumber) || null;
    const ready = nativeComposerTextarea();
    if (ready && composerBridgeState.nativeTopicId === chatState.topicId &&
      composerBridgeState.nativeReplyToPostNumber === requestedPost) {
      return Promise.resolve(ready);
    }
    if (composerBridgeState.connecting) {
      if (composerBridgeState.connectingTarget === requestedPost) return composerBridgeState.connecting;
      return composerBridgeState.connecting.catch(() => null).then(() => connectNativeComposer(postNumber));
    }
    const wrongTopic = composerBridgeState.nativeTopicId !== chatState.topicId;
    const wrongReplyTarget = requestedPost !== composerBridgeState.nativeReplyToPostNumber;
    const composeInput = composeUi().input;
    const restoreFocus = composeInput && document.activeElement === composeInput;
    if (!isComposerOpen() || wrongTopic || wrongReplyTarget) {
      if (!openNativeComposer(requestedPost)) {
        return Promise.reject(new Error("无法启动原生回复引擎"));
      }
    }
    const topicId = chatState.topicId;
    const connectionSerial = ++composerBridgeState.connectionSerial;
    composerBridgeState.connectingTarget = requestedPost;
    const connection = waitForNativeComposer(topicId).then((textarea) => {
      if (chatState.topicId !== topicId) throw new Error("回复目标已切换，请重新输入");
      composerBridgeState.nativeTopicId = topicId;
      composerBridgeState.nativeReplyToPostNumber = requestedPost;
      bindNativeComposerInput(textarea);
      syncFromNativeComposer(textarea);
      if (restoreFocus && composeInput?.isConnected) {
        textarea.blur();
        composeInput.focus({ preventScroll: true });
      }
      return textarea;
    });
    composerBridgeState.connecting = connection.finally(() => {
      if (composerBridgeState.connectionSerial === connectionSerial) {
        composerBridgeState.connecting = null;
        composerBridgeState.connectingTarget = null;
      }
    });
    return composerBridgeState.connecting;
  }

  function handleComposerInput(input) {
    storeComposerDraft(input.value);
    if (composeUi().status?.classList.contains("error")) setComposeStatus("", "", false);
    updateComposeSendState();
    const correctTopic = nativeComposerMatchesTopic(chatState.topicId);
    const correctTarget = composerBridgeState.nativeReplyToPostNumber === composerBridgeState.replyToPostNumber;
    if (nativeComposerTextarea() && correctTopic && correctTarget) {
      // 只写入 DOM，不派发原生 input 事件；否则 Discourse 会在输入 #/@ 时弹出补全层。
      setNativeComposerValue(input.value);
    }
  }

  function handleComposerKeydown(event) {
    if (event.__dingtalkComposerGuarded) return;
    event.stopPropagation();
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    submitComposerFromUi(event);
  }

  function guardComposerShortcut(event) {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest("textarea.dingtalk-chat-compose")) return;
    event.__dingtalkComposerGuarded = true;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") event.preventDefault();
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      submitComposerFromUi(event);
    }
    event.stopImmediatePropagation();
  }

  function submitComposerFromUi(event) {
    event?.preventDefault?.();
    submitComposer().catch(reportComposerError);
  }

  function replyTargetLabel(postNumber) {
    const message = document.querySelector(`.dingtalk-msg[data-post-number="${postNumber}"]`);
    const name = message?.querySelector(".dingtalk-msg-name")?.textContent?.trim();
    return name ? `回复 ${name} · #${postNumber}` : `回复消息 #${postNumber}`;
  }

  function showTargetedReply(postNumber) {
    const { target } = composeUi();
    composerBridgeState.replyToPostNumber = Number(postNumber) || null;
    if (!target || !composerBridgeState.replyToPostNumber) return;
    target.querySelector("span").textContent = replyTargetLabel(postNumber);
    target.hidden = false;
  }

  function hideTargetedReply() {
    const { target } = composeUi();
    composerBridgeState.replyToPostNumber = null;
    if (target) target.hidden = true;
  }

  function cancelTargetedReply(event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    hideTargetedReply();
    composeUi().input?.focus();
  }

  function switchComposerTopic(topicId) {
    closeOfficialEmojiPicker();
    const { input } = composeUi();
    const previousTopicId = composerBridgeState.topicId;
    if (input && previousTopicId) {
      composerBridgeState.drafts.set(previousTopicId, input.value);
    }
    composerBridgeState.topicId = topicId || null;
    composerBridgeState.connectionSerial += 1;
    composerBridgeState.connecting = null;
    composerBridgeState.connectingTarget = null;
    if (previousTopicId !== composerBridgeState.topicId) {
      composerBridgeState.nativeTopicId = null;
      composerBridgeState.nativeReplyToPostNumber = null;
    }
    hideTargetedReply();
    if (input) input.value = composerBridgeState.drafts.get(topicId) || "";
    setComposeStatus("", "", false);
    updateComposeSendState();
  }

  function setComposerPlaceholder(title) {
    const { input } = composeUi();
    if (!input) return;
    input.placeholder = title ? `发送给 ${title}` : "发送消息";
  }

  function clickNativeReplyButton(postNumber) {
    if (postNumber) {
      const article = document.querySelector(
        `.post-stream article[data-post-number="${postNumber}"], #post_${postNumber}, article[id="post_${postNumber}"]`
      );
      const postReply = article?.querySelector(
        "button.reply, .post-controls button.reply, button.create.reply, .reply.create"
      );
      if (!postReply) return false;
      postReply.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
      return true;
    }
    const topicSelectors = [
      "#topic-footer-buttons button.create",
      "#topic-footer-buttons button.btn-primary.create",
      ".topic-footer-main-buttons button.create",
      ".topic-footer-main-buttons button.btn-primary",
      "button.btn-primary.create.reply",
      "button.create.reply"
    ];
    for (const selector of topicSelectors) {
      const button = document.querySelector(selector);
      if (!button || button.id === "create-topic" || button.closest(".d-header")) continue;
      button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
      return true;
    }
    return false;
  }

  function openComposerViaService(postNumber) {
    const owner = getEmberOwner();
    if (!owner) return false;
    const composer = getComposerService(owner);
    if (!composer) return false;
    const topic = getTopicModel(owner);
    const Composer = discourseRequire("discourse/models/composer");
    const REPLY = Composer?.REPLY || Composer?.default?.REPLY || "reply";

    try {
      if (postNumber) {
        const post = findLoadedPost(topic, postNumber);
        if (!post) return false;
        if (post && typeof composer.replyTo === "function") {
          composer.replyTo(post);
          return true;
        }
        if (post && typeof composer.open === "function") {
          composer.open({
            action: REPLY,
            post,
            draftKey: topic?.get?.("draft_key") || topic?.draft_key || `topic_${chatState.topicId}`,
            draftSequence: topic?.get?.("draft_sequence") ?? topic?.draft_sequence
          });
          return true;
        }
        return false;
      }

      if (topic && typeof composer.replyToTopic === "function") {
        composer.replyToTopic(REPLY, topic);
        return true;
      }
      if (topic && typeof composer.open === "function") {
        composer.open({
          action: REPLY,
          topic,
          draftKey: topic.get?.("draft_key") || topic.draft_key || `topic_${chatState.topicId}`,
          draftSequence: topic.get?.("draft_sequence") ?? topic.draft_sequence,
          title: topic.get?.("title") || topic.title,
          categoryId: topic.get?.("category_id") || topic.category_id
        });
        return true;
      }
    } catch (err) {
      console.warn("[linuxdo-dingtalk] composer service open failed", err);
    }
    return false;
  }

  function attemptComposerOpen(label, action) {
    try {
      return Boolean(action());
    } catch (error) {
      console.error(`[linuxdo-dingtalk] ${label} failed`, error);
      return false;
    }
  }

  function tryComposerStrategies(postNumber) {
    const strategies = [
      ["composer service", () => openComposerViaService(postNumber)],
      ["native reply button", () => clickNativeReplyButton(postNumber)]
    ];
    for (const [label, action] of strategies) {
      if (attemptComposerOpen(label, action)) return true;
    }
    return false;
  }

  function closeNativeComposerForTopicSwitch() {
    const owner = getEmberOwner();
    const composer = owner ? getComposerService(owner) : null;
    if (!composer) return false;
    if (typeof composer.saveAndCloseComposer === "function") {
      composer.saveAndCloseComposer();
      return true;
    }
    if (typeof composer.close === "function") {
      composer.close();
      return true;
    }
    return false;
  }

  function retargetActiveComposer(postNumber) {
    const requestedPost = Number(postNumber) || null;
    const wrongTopic = composerBridgeState.nativeTopicId !== chatState.topicId;
    const wrongReplyTarget = requestedPost !== composerBridgeState.nativeReplyToPostNumber;
    if (wrongTopic) {
      if (!closeNativeComposerForTopicSwitch() || !openComposerViaService(requestedPost)) {
        throw new Error("无法切换原生回复话题");
      }
      return;
    }
    if (wrongReplyTarget && !retargetOpenNativeComposer(requestedPost)) {
      throw new Error("无法更新原生回复目标");
    }
  }

  /** 启动后台 Discourse composer；它在 IM 模式中始终保持离屏。 */
  function openNativeComposer(postNumber) {
    try {
      if (isComposerOpen()) {
        retargetActiveComposer(postNumber);
        return true;
      }
      const opened = tryComposerStrategies(postNumber);
      if (opened) return true;
      console.warn("[linuxdo-dingtalk] openNativeComposer failed", { topicId: chatState.topicId, postNumber });
      return false;
    } catch (err) {
      console.error("[linuxdo-dingtalk] openNativeComposer crashed", err);
      return false;
    }
  }

  function nativeComposerErrorText() {
    const root = document.querySelector("#reply-control.open, #reply-control.fullscreen, #reply-control.edit-title");
    const error = root?.querySelector(NATIVE_COMPOSER_ERROR);
    return error?.textContent?.replace(/\s+/g, " ").trim() || "";
  }

  function nativeSubmitButton() {
    const root = document.querySelector("#reply-control.open, #reply-control.fullscreen, #reply-control.edit-title");
    if (!root) return null;
    const buttons = [...root.querySelectorAll(`${NATIVE_COMPOSER_SUBMIT}, button[type='submit']`)];
    return buttons.find((button) => !button.hidden && button.getAttribute("aria-hidden") !== "true") || buttons[0] || null;
  }

  function dismissNativeComposerPopups() {
    closeOfficialEmojiPicker();
    const selectors = [
      ".autocomplete", ".autocomplete-container", ".d-editor-popup", ".tag-chooser"
    ];
    document.querySelectorAll(selectors.join(", ")).forEach((node) => {
      node.hidden = true;
      node.setAttribute("aria-hidden", "true");
    });
  }

  function waitForComposerSubmitOutcome(initialValue) {
    if (!isComposerOpen()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const finish = (error) => {
        clearTimeout(timer);
        observer.disconnect();
        if (error) reject(error); else resolve();
      };
      const inspect = () => {
        if (!isComposerOpen()) {
          finish();
          return;
        }
        const errorText = nativeComposerErrorText();
        if (errorText) {
          finish(new Error(errorText));
          return;
        }
        const textarea = nativeComposerTextarea();
        if (initialValue && textarea && !textarea.value.trim()) finish();
      };
      const observer = new MutationObserver(inspect);
      const timer = setTimeout(() => {
        finish(new Error("发送状态未确认，请切换原生视图查看具体错误"));
      }, COMPOSER_SUBMIT_TIMEOUT_MS);
      // 只观察 composer 容器：等待期间编辑器预览会随按键高频重渲染，全文档监听代价过高
      const composerScope = document.querySelector("#reply-control") || document.documentElement;
      observer.observe(composerScope, { attributes: true, childList: true, subtree: true });
      inspect();
    });
  }

  function withSubmittedReplyMetadata(post, requestedPostNumber) {
    if (!post || typeof post !== "object") return post;
    const replyNumber = Number(post.reply_to_post_number || requestedPostNumber) || 0;
    if (!replyNumber) return post;
    const target = chatState.postsByNumber.get(replyNumber);
    const replyUser = post.reply_to_user || (target ? {
      id: postUserId(target),
      username: postUsername(target),
      name: target.name,
      avatar_template: target.avatar_template
    } : null);
    return {
      ...post,
      reply_to_post_number: replyNumber,
      ...(replyUser ? { reply_to_user: replyUser } : {})
    };
  }

  function completeComposerSubmission(input, submittedPost) {
    const topicId = chatState.topicId;
    const requestedReply = composerBridgeState.replyToPostNumber;
    input.value = "";
    storeComposerDraft("");
    hideTargetedReply();
    clearNativeComposerDraft();
    composerBridgeState.nativeTopicId = null;
    composerBridgeState.nativeReplyToPostNumber = null;
    setComposeStatus("已发送", "success", false);
    if (topicId) {
      const rawPost = submittedPost?.post || submittedPost;
      const post = withSubmittedReplyMetadata(rawPost, requestedReply);
      if (post && (post.id || post.post_number)) {
        appendFreshPosts([post], document.querySelector(".dingtalk-chat-body"));
      }
      syncNewPostsFromDom();
      scheduleSubmittedPostSync(topicId);
      refreshTopicAfterSubmission(topicId).catch((error) => {
        console.error("[linuxdo-dingtalk] submitted post refresh failed", error);
        setComposeStatus("已发送，但当前页同步失败，请点击刷新", "error", true);
      });
    }
  }

  async function submitNativeReply(raw) {
    const requestedPost = composerBridgeState.replyToPostNumber;
    let clicked = false;
    try {
      await connectNativeComposer(requestedPost);
      setNativeComposerValue(raw, { notify: true, emitInput: false });
      await delay(COMPOSER_INPUT_SETTLE_MS);
      let button = nativeSubmitButton();
      if (!button) throw new Error("找不到原生发送按钮");
      if (button.disabled || button.getAttribute("aria-disabled") === "true") {
        setNativeComposerValue(raw, { notify: true, emitInput: true });
        dismissNativeComposerPopups();
        await delay(COMPOSER_INPUT_SETTLE_MS);
        button = nativeSubmitButton();
      }
      if (!button || button.disabled || button.getAttribute("aria-disabled") === "true") {
        throw new Error(nativeComposerErrorText() || "内容未达到站点发送要求");
      }
      dismissNativeComposerPopups();
      clicked = true;
      button.click();
      await waitForComposerSubmitOutcome(raw);
    } catch (error) {
      if (error && typeof error === "object") error.submissionStarted = clicked;
      throw error;
    }
  }

  function isSubmissionTimeout(error) {
    return /发送状态未确认|未在规定时间内就绪/.test(String(error?.message || error || ""));
  }

  async function recoverTimedOutSubmission(raw, replyTo) {
    const beforeStreamLength = chatState.stream.length;
    const refreshed = await refreshTopicOnce(chatState.topicId).catch(() => 0);
    if (refreshed > 0 || chatState.stream.length > beforeStreamLength) return null;
    return submitReplyViaApi(raw, replyTo);
  }

  async function submitComposer() {
    const { input } = composeUi();
    if (!input || !input.value.trim() || composerBridgeState.submitting || composerBridgeState.uploading) return;
    if (!chatState.topicId) throw new Error("请先打开一个话题");
    composerBridgeState.submitting = true;
    updateComposeSendState();
    setComposeStatus("正在发送…", "busy", true);
    const raw = input.value;
    const replyTo = composerBridgeState.replyToPostNumber;
    try {
      let apiError = null;
      try {
        const post = await submitReplyViaApi(raw, replyTo);
        completeComposerSubmission(input, post);
        return;
      } catch (error) {
        apiError = error;
      }
      try {
        await submitNativeReply(raw);
        completeComposerSubmission(input);
      } catch (error) {
        if (error?.submissionStarted && isSubmissionTimeout(error)) {
          try {
            const post = await recoverTimedOutSubmission(raw, replyTo);
            completeComposerSubmission(input, post);
            return;
          } catch (fallbackError) {
            throw new Error(`${error.message || "原生回复失败"}；备用路径：${fallbackError.message}`);
          }
        }
        if (error?.submissionStarted) throw error;
        try {
          const post = await submitReplyViaApi(raw, replyTo);
          completeComposerSubmission(input, post);
        } catch (fallbackError) {
          const details = [apiError, fallbackError]
            .filter(Boolean)
            .map((item) => item.message)
            .join("；");
          throw new Error(`${error.message || "原生回复失败"}${details ? `；备用路径：${details}` : ""}`);
        }
      }
    } finally {
      composerBridgeState.submitting = false;
      updateComposeSendState();
    }
  }

  function replyToPost(postNumber) {
    showTargetedReply(postNumber);
    composeUi().input?.focus();
  }

  const TIME_SEP_GAP = 10 * 60 * 1000;

  function renderBubbles(posts, myName) {
    rememberChatPosts(posts);
    const frag = [];
    let lastTime = 0;
    for (const post of posts) {
      if (post.id && (post.actions_summary || []).some((a) => a.id === 2 && a.acted)) {
        likedPosts.add(post.id);
      }
      const t = new Date(post.created_at).getTime();
      if (t - lastTime > TIME_SEP_GAP) {
        frag.push(`<div class="dingtalk-msg-time-sep">${escapeHtml(formatClock(post.created_at))}</div>`);
      }
      lastTime = t;
      frag.push(bubbleHtml(post, myName));
    }
    return frag.join("");
  }

  async function fetchPostsByIds(topicId, ids) {
    if (!ids.length) return [];
    const query = ids.map((id) => `post_ids[]=${encodeURIComponent(id)}`).join("&");
    const data = await api(`/t/${topicId}/posts.json?${query}`);
    return data?.post_stream?.posts || data?.posts || [];
  }

  async function postsForTopicOpening(topicId, stream, posts, aroundPostNumber) {
    const ordered = orderedTopicPosts(posts, stream);
    const target = Number(aroundPostNumber) || 0;
    if (target > 1) return ordered;
    if (!stream.length || ordered.some((post) => postNumberOf(post) === 1)) return ordered;
    const loaded = new Set(ordered.map(postIdOf));
    const missing = stream.slice(0, POST_SYNC_BATCH_SIZE)
      .filter((id) => !loaded.has(String(id)));
    if (!missing.length) return ordered;
    try {
      const fetched = await fetchPostsByIds(topicId, missing);
      return orderedTopicPosts(ordered.concat(fetched), stream);
    } catch (error) {
      console.error("[linuxdo-dingtalk] failed to load the topic opening posts", error);
      return ordered;
    }
  }

  function openingPostNumber(topicId, topicData) {
    const fromPath = postNumberFromPath(location.pathname);
    if (fromPath > 0) return fromPath;
    const remembered = getRememberedPost(topicId);
    if (remembered > 0) return remembered;
    const fromList = listState.topics.find((topic) => Number(topic.id) === Number(topicId));
    const fromTopic = Number(fromList?.last_read_post_number || topicData?.last_read_post_number) || 0;
    return fromTopic > 0 ? fromTopic : 0;
  }

  async function fetchTopicJson(topicId, postNumber, force) {
    const opts = force ? { cache: "no-store" } : {};
    const n = Number(postNumber) || 0;
    if (n > 1) {
      try {
        return await api(`/t/${topicId}/${n}.json`, opts);
      } catch (error) {
        console.warn("[linuxdo-dingtalk] failed to load topic at post", n, error);
      }
    }
    return await api(`/t/${topicId}.json`, opts);
  }

  function rememberTopicPost(topicId, postNumber) {
    const id = Number(topicId);
    const n = Number(postNumber) || 0;
    if (!id || n < 1) return;
    const map = readLastReadMap();
    if (Number(map[id]) === n) {
      syncTopicLastReadHref(id, n);
      return;
    }
    map[id] = n;
    const keys = Object.keys(map);
    if (keys.length > LAST_READ_MAX_TOPICS) {
      for (const key of keys.slice(0, keys.length - LAST_READ_MAX_TOPICS)) delete map[key];
    }
    try {
      localStorage.setItem(LAST_READ_KEY, JSON.stringify(map));
    } catch { /* ignore quota */ }
    const topic = listState.topics.find((item) => Number(item.id) === id);
    if (topic) topic.last_read_post_number = n;
    syncTopicLastReadHref(id, n);
  }

  function syncTopicLastReadHref(topicId, postNumber) {
    const row = document.querySelector(`.dingtalk-conv[data-topic-id="${topicId}"]`);
    if (!row) return;
    const current = row.getAttribute("href") || "";
    const slug = topicRouteFromPath(current).slug || chatState.slug || "topic";
    const next = postNumber > 1 ? `/t/${slug}/${topicId}/${postNumber}` : `/t/${slug}/${topicId}`;
    if (current !== next) row.setAttribute("href", next);
  }

  function replaceTopicPostUrl(topicId, postNumber) {
    const current = topicRouteFromPath(location.pathname);
    if (Number(current.topicId) !== Number(topicId)) return;
    const n = Number(postNumber) || 0;
    if ((current.postNumber || 0) === n || (n <= 1 && current.postNumber <= 1)) return;
    const slug = current.slug || chatState.slug || "topic";
    const path = n > 1 ? `/t/${slug}/${topicId}/${n}` : `/t/${slug}/${topicId}`;
    const next = path + location.search + location.hash;
    if (`${location.pathname}${location.search}${location.hash}` === next) return;
    suppressHistoryApply = true;
    try {
      history.replaceState(history.state, "", next);
    } finally {
      suppressHistoryApply = false;
    }
  }

  function visibleTopicPosts(body) {
    if (!body) return [];
    const rect = body.getBoundingClientRect();
    const posts = [];
    for (const msg of body.querySelectorAll(".dingtalk-msg[data-post-number]")) {
      const box = msg.getBoundingClientRect();
      if (box.bottom <= rect.top + 8 || box.top >= rect.bottom - 8) continue;
      const number = Number(msg.dataset.postNumber) || 0;
      if (number) posts.push(number);
    }
    return posts;
  }

  function scrollChatToPost(body, postNumber) {
    if (!body || !postNumber) return false;
    const el = body.querySelector(`.dingtalk-msg[data-post-number="${postNumber}"]`);
    if (!el) return false;
    const delta = el.getBoundingClientRect().top - body.getBoundingClientRect().top;
    chatState.pinningScroll = true;
    body.scrollTop = Math.max(0, body.scrollTop + delta);
    requestAnimationFrame(() => {
      chatState.pinningScroll = false;
    });
    return true;
  }

  function keepChatAtPost(body, postNumber) {
    if (!body || !postNumber) return;
    chatState.pinnedPost = postNumber;
    const pin = () => {
      if (Number(chatState.pinnedPost) !== Number(postNumber)) return;
      scrollChatToPost(body, postNumber);
    };
    pin();
    const pending = [...body.querySelectorAll("img")].filter((image) => !image.complete);
    pending.forEach((image) => {
      image.addEventListener("load", pin, { once: true });
      image.addEventListener("error", pin, { once: true });
    });
    [50, 160, 400, 800].forEach((delay) => setTimeout(pin, delay));
    setTimeout(() => {
      pin();
      if (Number(chatState.pinnedPost) === Number(postNumber)) chatState.pinnedPost = 0;
    }, 1000);
  }

  function markPostsOnscreen(postNumbers) {
    const owner = getEmberOwner();
    const screenTrack = owner ? safeLookup(owner, "service:screen-track") : null;
    if (!screenTrack || typeof screenTrack.setOnscreen !== "function") return false;
    try {
      screenTrack.setOnscreen(postNumbers, postNumbers);
      return true;
    } catch {
      return false;
    }
  }

  function reportReadTimings(topicId, postNumbers) {
    if (!topicId || !postNumbers.length) return;
    if (markPostsOnscreen(postNumbers)) return;
    const body = new URLSearchParams();
    body.set("topic_id", String(topicId));
    body.set("topic_time", "400");
    for (const number of postNumbers) body.set(`timings[${number}]`, "400");
    fetch("/topics/timings", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "X-CSRF-Token": csrfToken(),
        "X-Requested-With": "XMLHttpRequest",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"
      },
      body: body.toString()
    }).catch(() => {});
  }

  const trackVisibleTopicPost = debounce(() => {
    if (!chatState.topicId || chatState.pinnedPost || chatState.pinningScroll) return;
    const body = document.querySelector(".dingtalk-chat-body");
    const visible = visibleTopicPosts(body);
    const postNumber = visible[0];
    if (!postNumber) return;
    rememberTopicPost(chatState.topicId, postNumber);
    replaceTopicPostUrl(chatState.topicId, postNumber);
    reportReadTimings(chatState.topicId, visible);
  }, 220);

  async function loadTopic(topicId, force = false) {
    if (!topicId || chatState.loading) return;
    if (!force && chatState.topicId === topicId) {
      syncListActive();
      return;
    }
    const sameTopic = chatState.topicId === topicId;
    if (!sameTopic) chatState.postsByNumber = new Map();
    if (!sameTopic) closeEditDialog(true);
    const requestedPost = openingPostNumber(topicId, null);
    chatState.loading = true;
    chatState.topicId = topicId;
    ensureChatPanel();
    if (!sameTopic) switchComposerTopic(topicId);
    const body = document.querySelector(".dingtalk-chat-body");
    if (body && !sameTopic) {
      delete body.dataset.state;
      body.innerHTML = `<div class="dingtalk-chat-loading">加载中…</div>`;
    }
    try {
      let data = await fetchTopicJson(topicId, requestedPost, force);
      if (chatState.topicId !== topicId) return; // 路由已切走
      let openPost = openingPostNumber(topicId, data);
      if (!requestedPost && openPost > 1 && !((data.post_stream && data.post_stream.posts) || [])
        .some((post) => postNumberOf(post) === openPost)) {
        try {
          data = await fetchTopicJson(topicId, openPost, force);
        } catch { /* 保留首页 */ }
        if (chatState.topicId !== topicId) return;
      }
      const stream = (data.post_stream && data.post_stream.stream) || [];
      const posts = await postsForTopicOpening(
        topicId,
        stream,
        (data.post_stream && data.post_stream.posts) || [],
        openPost
      );
      if (chatState.topicId !== topicId) return;
      renderPinnedBanner(posts);
      renderMemberPanel(data, posts);
      chatState.stream = stream.length ? stream.slice() : posts.map((post) => post.id);
      chatState.slug = data.slug || chatState.slug || topicRouteFromPath(location.pathname).slug || "";
      const loadedIndexes = posts.map((post) => streamIndexOf(post.id)).filter((index) => index >= 0);
      chatState.renderedFirstIdx = loadedIndexes.length ? Math.min(...loadedIndexes) : 0;
      chatState.renderedLastIdx = loadedIndexes.length ? Math.max(...loadedIndexes) : -1;
      chatState.renderedLastNumber = posts.reduce(
        (max, post) => Math.max(max, Number(post.post_number) || 0),
        0
      );
      chatState.hasOlder = chatState.renderedFirstIdx > 0;
      chatState.hasNewer = chatState.renderedLastIdx >= 0 &&
        chatState.renderedLastIdx < chatState.stream.length - 1;
      chatState.title = data.title || "";
      setTopicBookmarkState(Boolean(topicBookmarkFrom(data)));
      bindBookmarkEvents();

      const panel = document.querySelector(".dingtalk-chat-panel");
      if (panel) panel.dataset.empty = "0";
      const title = document.querySelector(".dingtalk-chat-title");
      const sub = document.querySelector(".dingtalk-chat-sub");
      if (title) title.textContent = chatState.title;
      const participants = data.participant_count ||
        (data.details && data.details.participants ? data.details.participants.length : 0);
      const count = document.querySelector(".dingtalk-chat-count");
      if (count) {
        if (participants) {
          count.style.display = "";
          count.innerHTML = `${ICONS.users}${participants}`;
        } else {
          count.style.display = "none";
          count.textContent = "";
        }
      }
      const replyTotal = data.posts_count || posts.length;
      chatState.replyTotal = replyTotal;
      if (sub) sub.textContent = `归属于 linux.do · ${replyTotal} 条回复`;
      document.title = `${chatState.title} - Linux DO`;

      setComposerPlaceholder(chatState.title);

      const chatAvatar = document.querySelector(".dingtalk-chat-avatar");
      if (chatAvatar) {
        chatAvatar.style.display = "";
        const op = posts.find((p) => p.post_number === 1) || posts[0] || null;
        const authorName = userDisplayName(op, (op && op.username) || chatState.title || "?");
        syncUserCardElement(".dingtalk-chat-avatar", op);
        if (!isMaskAvatar() && op && op.avatar_template) {
          chatAvatar.style.background = "transparent";
          chatAvatar.innerHTML = `<img src="${escapeHtml(fullAvatarUrl(op.avatar_template))}" alt="" loading="lazy">`;
        } else {
          chatAvatar.style.background = avatarColor(authorName);
          chatAvatar.textContent = avatarLetter(authorName);
        }
      }
      loadCategories().then(() => {
        if (chatState.topicId !== topicId) return;
        const cat = data.category_id ? categoryById(data.category_id) : null;
        const chipsBox = document.querySelector(".dingtalk-chat-chips");
        if (chipsBox) {
          chipsBox.innerHTML = cat
            ? `<a class="dingtalk-chat-chip" href="/c/${escapeHtml(cat.slug)}/${cat.id}"><span class="dingtalk-nav2-cat-dot" style="background:#${escapeHtml(cat.color || "8F959E")}"></span>${escapeHtml(cat.name)}</a>`
            : "";
        }
        if (cat && sub) sub.textContent = `归属于 ${cat.name} · ${chatState.replyTotal || replyTotal} 条回复`;
      });

      if (body) {
        body.innerHTML = renderBubbles(posts, getCurrentUsername()) ||
          `<div class="dingtalk-chat-empty">${ICONS.msg}<div>暂无消息</div></div>`;
        hydrateChatImages(body);
        syncRenderedWindow(body);
        if (sameTopic) {
          body.scrollTop = Math.min(body.scrollTop, body.scrollHeight);
        } else if (openPost > 1) {
          rememberTopicPost(topicId, openPost);
          replaceTopicPostUrl(topicId, openPost);
          keepChatAtPost(body, openPost);
        } else {
          body.scrollTop = 0;
          rememberTopicPost(topicId, openPost || 1);
          replaceTopicPostUrl(topicId, openPost || 1);
        }
      }
      syncListActive();
    } catch (err) {
      renderChatError(`话题加载失败（${err && err.message}），可能无权限或已被删除`);
    } finally {
      chatState.loading = false;
    }
  }

  function postNumberOf(post) {
    return Number(post?.post_number) || 0;
  }

  function postIdOf(post) {
    const id = post?.id;
    return id == null ? "" : String(id);
  }

  function sortPostsByStream(posts, ids = []) {
    const order = new Map(ids.map((id, index) => [String(id), index]));
    return posts.slice().sort((a, b) => {
      const ai = order.has(postIdOf(a)) ? order.get(postIdOf(a)) : Number.MAX_SAFE_INTEGER;
      const bi = order.has(postIdOf(b)) ? order.get(postIdOf(b)) : Number.MAX_SAFE_INTEGER;
      return ai - bi || postNumberOf(a) - postNumberOf(b);
    });
  }

  function orderedTopicPosts(posts, stream) {
    return sortPostsByStream(posts, stream);
  }

  function syncRenderedWindow(body) {
    if (!body) return;
    const indexes = new Set();
    let maxNumber = 0;
    for (const message of body.querySelectorAll(".dingtalk-msg[data-post-number]")) {
      maxNumber = Math.max(maxNumber, Number(message.dataset.postNumber) || 0);
      const index = streamIndexOf(message.dataset.postId);
      if (index >= 0) indexes.add(index);
    }
    if (!indexes.size) {
      chatState.renderedLastNumber = Math.max(chatState.renderedLastNumber, maxNumber);
      return;
    }
    let first = Infinity;
    let last = -1;
    for (const index of indexes) first = Math.min(first, index);
    for (let index = first; indexes.has(index); index += 1) last = index;
    chatState.renderedFirstIdx = first;
    chatState.renderedLastIdx = last;
    chatState.renderedLastNumber = maxNumber;
    chatState.hasOlder = first > 0;
    chatState.hasNewer = last < chatState.stream.length - 1;
  }

  /** 向上滚动加载更早的帖子 */
  async function loadOlderPosts() {
    if (!chatState.hasOlder || chatState.loading || !chatState.topicId) return;
    const ids = chatState.stream.slice(Math.max(0, chatState.renderedFirstIdx - 20), chatState.renderedFirstIdx);
    if (!ids.length) return;
    chatState.loading = true;
    const body = document.querySelector(".dingtalk-chat-body");
    try {
      const qs = ids.map((id) => `post_ids[]=${id}`).join("&");
      const data = await api(`/t/${chatState.topicId}/posts.json?${qs}`);
      const posts = sortPostsByStream(
        (data.post_stream && data.post_stream.posts) || data.posts || [],
        ids
      );
      if (body && posts.length) {
        const prevHeight = body.scrollHeight;
        body.insertAdjacentHTML("afterbegin", renderBubbles(posts, getCurrentUsername()));
        hydrateChatImages(body);
        body.scrollTop += body.scrollHeight - prevHeight;
        syncRenderedWindow(body);
      }
    } catch { /* 保留现状 */ } finally {
      chatState.loading = false;
    }
  }

  /** 向下滚动加载更新的帖子（话题很长时不能只留首屏一页） */
  async function loadNewerPosts() {
    if (!chatState.hasNewer || chatState.loading || !chatState.topicId) return;
    const start = chatState.renderedLastIdx + 1;
    if (start <= 0 || start >= chatState.stream.length) {
      chatState.hasNewer = false;
      return;
    }
    const ids = chatState.stream.slice(start, start + 20);
    if (!ids.length) {
      chatState.hasNewer = false;
      return;
    }
    chatState.loading = true;
    const body = document.querySelector(".dingtalk-chat-body");
    try {
      const qs = ids.map((id) => `post_ids[]=${id}`).join("&");
      const data = await api(`/t/${chatState.topicId}/posts.json?${qs}`);
      const posts = sortPostsByStream(
        (data.post_stream && data.post_stream.posts) || data.posts || [],
        ids
      );
      appendFreshPosts(posts, body);
    } catch { /* 保留现状 */ } finally {
      chatState.loading = false;
    }
  }

  function streamIndexOf(id) {
    if (id == null) return -1;
    return chatState.stream.findIndex((candidate) => String(candidate) === String(id));
  }

  function appendFreshPosts(posts, body, options = {}) {
    if (!body || !Array.isArray(posts) || !posts.length) return 0;
    rememberChatPosts(posts);
    syncRenderedReplyReferences(posts, body);
    const renderedNumbers = new Set(
      [...body.querySelectorAll(".dingtalk-msg[data-post-number]")]
        .map((node) => Number(node.dataset.postNumber))
        .filter((number) => number > 0)
    );
    const fresh = posts
      .filter((post) => {
        const number = postNumberOf(post);
        return number > 0 && !renderedNumbers.has(number);
      })
      .sort((a, b) => postNumberOf(a) - postNumberOf(b));
    if (!fresh.length) {
      syncRenderedWindow(body);
      return 0;
    }
    body.querySelector(".dingtalk-chat-empty")?.remove();
    const currentMax = Math.max(...renderedNumbers, 0);
    if (fresh.every((post) => postNumberOf(post) > currentMax)) {
      body.insertAdjacentHTML("beforeend", renderBubbles(fresh, getCurrentUsername()));
    } else {
      for (const post of fresh) {
        const target = [...body.querySelectorAll(".dingtalk-msg[data-post-number]")]
          .find((node) => Number(node.dataset.postNumber) > postNumberOf(post));
        const html = bubbleHtml(post, getCurrentUsername());
        if (target) target.insertAdjacentHTML("beforebegin", html);
        else body.insertAdjacentHTML("beforeend", html);
      }
    }
    hydrateChatImages(body);
    syncRenderedWindow(body);
    if (options.scroll !== false) body.scrollTop = body.scrollHeight;
    return fresh.length;
  }

  function nativeTopicPostElements() {
    const selectors = [
      ".post-stream article.topic-post",
      "#main-outlet article.topic-post",
      ".post-stream .topic-post[data-post-number]",
      "#main-outlet .topic-post[data-post-number]",
      ".post-stream article[data-post-number]",
      "#main-outlet article[data-post-number]"
    ];
    const elements = new Set();
    for (const selector of selectors) {
      document.querySelectorAll(selector).forEach((element) => elements.add(element));
    }
    return [...elements].filter((element) => {
      const parent = element.parentElement?.closest("article.topic-post, .topic-post[data-post-number]");
      return !parent || parent === element;
    });
  }

  function nativePostIdentity(article) {
    const postArticle = nativePostArticle(article);
    const author = article.querySelector(
      ".topic-meta-data a[href*='/u/'], .names a[href*='/u/'], " +
      ".topic-meta-data [data-user-card], .names [data-user-card], " +
      "a[data-user-card], [data-username]"
    );
    const username = usernameFromElement(author);
    const id = userIdFromElement(postArticle) || userIdFromElement(author);
    const fullName = article.querySelector(
      ".topic-meta-data .full-name, .names .full-name"
    )?.textContent?.trim() || author?.textContent?.trim() || username || "?";
    return { username: username || "", id, name: fullName };
  }

  function nativePostArticle(element) {
    if (element.matches("article[data-post-id]")) return element;
    return element.querySelector("article[data-post-id]") || element;
  }

  function nativePostIsMine(article, author, identity) {
    const postArticle = nativePostArticle(article);
    if (article.classList.contains("current-user-post") || postArticle.classList.contains("current-user-post")) return true;
    const articleFlag = article.getAttribute("data-current-user-post");
    if (booleanFlag(articleFlag)) return true;
    const authorId = author.id || userIdFromElement(postArticle);
    if (authorId && identity.id && authorId === identity.id) return true;
    return Boolean(author.username && identity.username &&
      normalizeUsername(author.username) === normalizeUsername(identity.username));
  }

  /** 发帖后：原生隐藏流里出现的新帖 → 追加为气泡 */
  function syncNewPostsFromDom() {
    if (!chatState.topicId) return 0;
    const articles = nativeTopicPostElements();
    if (!articles.length) return 0;
    const body = document.querySelector(".dingtalk-chat-body");
    if (!body || body.querySelector(".dingtalk-chat-loading")) return 0;
    const current = getCurrentUserIdentity();
    const posts = [];
    for (const article of articles) {
      const number = Number(
        article.dataset.postNumber || (article.id || "").replace("post_", "")
      );
      if (!number || number <= chatState.renderedLastNumber) continue;
      const postArticle = nativePostArticle(article);
      const articleTopicId = Number(postArticle.dataset.topicId || article.dataset.topicId) || 0;
      if (articleTopicId && articleTopicId !== Number(chatState.topicId)) continue;
      const cooked = article.querySelector(".cooked");
      if (!cooked) continue;
      const author = nativePostIdentity(article);
      const avatarImg = article.querySelector(".topic-avatar img, .post-avatar img");
      const timeEl = article.querySelector(".post-info .relative-date, .relative-date");
      const username = author.username || "?";
      const mine = nativePostIsMine(article, author, current);
      const post = {
        id: Number(postArticle.dataset.postId || article.dataset.postIdValue) || undefined,
        post_number: number,
        username,
        name: author.name,
        avatar_template: avatarImg?.currentSrc || avatarImg?.src || "",
        cooked: cooked.innerHTML,
        created_at: (timeEl && (timeEl.getAttribute("title") || timeEl.dataset.time)) || new Date().toISOString(),
        yours: mine
      };
      posts.push(post);
    }
    return appendFreshPosts(posts, body);
  }

  function scheduleSubmittedPostSync(topicId) {
    for (const delayMs of POST_SYNC_RETRY_DELAYS_MS) {
      setTimeout(() => {
        if (chatState.topicId === topicId) syncNewPostsFromDom();
      }, delayMs);
    }
  }

  function updateReplySummary(data) {
    const sub = document.querySelector(".dingtalk-chat-sub");
    if (!sub) return;
    const stream = data?.post_stream?.stream || [];
    const total = Number(data?.posts_count) || stream.length;
    if (!total) return;
    chatState.replyTotal = total;
    const current = sub.textContent.trim();
    const prefix = current.split(" · ")[0] || "归属于 linux.do";
    sub.textContent = `${prefix} · ${total} 条回复`;
  }

  function setRefreshedStream(stream, body) {
    if (!Array.isArray(stream) || !stream.length) return [];
    const previousStream = chatState.stream;
    const previousLastId = previousStream[chatState.renderedLastIdx];
    const anchor = previousLastId == null
      ? -1
      : stream.findIndex((id) => String(id) === String(previousLastId));
    chatState.stream = stream.slice();
    if (body) syncRenderedWindow(body);
    if (!body || chatState.renderedLastIdx < 0) {
      chatState.renderedLastIdx = anchor >= 0 ? anchor : Math.min(chatState.renderedLastIdx, stream.length - 1);
    }
    chatState.hasNewer = chatState.renderedLastIdx < stream.length - 1;
    return stream.slice(Math.max(0, chatState.renderedLastIdx + 1), chatState.renderedLastIdx + 1 + POST_SYNC_BATCH_SIZE);
  }

  async function loadSubmittedTail(topicId, ids, loadedIds, body) {
    const missing = ids.filter((id) => !loadedIds.has(String(id)));
    if (!missing.length) return 0;
    const posts = sortPostsByStream(await fetchPostsByIds(topicId, missing), missing);
    return appendFreshPosts(posts, body);
  }

  async function refreshTopicOnce(topicId) {
    const data = await api(`/t/${topicId}.json`, { cache: "no-store" });
    if (chatState.topicId !== topicId) return;
    const body = document.querySelector(".dingtalk-chat-body");
    const stream = data?.post_stream?.stream || [];
    const posts = data?.post_stream?.posts || data?.posts || [];
    const tailIds = setRefreshedStream(stream, body);
    let appended = appendFreshPosts(posts, body);
    const loadedIds = new Set(posts.map((post) => post?.id).filter(Boolean).map(String));
    appended += await loadSubmittedTail(topicId, tailIds, loadedIds, body);
    if (chatState.topicId === topicId) {
      chatState.hasNewer = chatState.renderedLastIdx < chatState.stream.length - 1;
      updateReplySummary(data);
      appended += syncNewPostsFromDom();
    }
    return appended;
  }

  async function refreshTopicAfterSubmission(topicId) {
    if (!topicId || chatState.topicId !== topicId) return;
    await delay(COMPOSER_INPUT_SETTLE_MS);
    let lastError = null;
    for (const delayMs of POST_SYNC_RETRY_DELAYS_MS) {
      if (delayMs) await delay(delayMs);
      if (chatState.topicId !== topicId) return;
      try {
        if (await refreshTopicOnce(topicId)) return;
      } catch (error) {
        lastError = error;
        console.error("[linuxdo-dingtalk] submitted post refresh attempt failed", error);
      }
    }
    if (lastError) throw lastError;
  }

  /* ============================== 原生视图切换 ============================== */

  function ensureModeFab() {
    let fab = document.querySelector(".dingtalk-mode-fab");
    if (getViewMode() !== "native") {
      fab?.remove();
      return;
    }
    if (fab) return;
    fab = document.createElement("button");
    fab.className = "dingtalk-mode-fab";
    fab.title = "切回钉钉 IM 视图";
    fab.innerHTML = ICONS.chat;
    fab.addEventListener("click", () => {
      setViewMode("im");
      location.reload();
    });
    document.body.appendChild(fab);
  }

  /* ============================== 编排 ============================== */

  function removePanels() {
    closeNotifMenu();
    closeImageViewer();
    closeEditDialog(true);
    closeOfficialEmojiPicker();
    document.documentElement.classList.remove("dingtalk-members-open");
    document.querySelector(".dingtalk-list-panel")?.remove();
    document.querySelector(".dingtalk-chat-panel")?.remove();
    document.querySelector(".dingtalk-member-panel")?.remove();
    document.querySelector(".dingtalk-rail")?.remove();
    document.querySelector(".dingtalk-rail-resizer")?.remove();
    document.querySelector(".dingtalk-list-resizer")?.remove();
    document.querySelector(".dingtalk-theme-menu")?.remove();
    document.querySelector(".dingtalk-edit-dialog")?.remove();
  }

  function applyTheme() {
    if (otherThemeActive()) {
        console.warn("[linuxdo-dingtalk] 检测到其他主题脚本已启用，钉钉主题自动避让。请只保留其中一个。");
      document.documentElement.classList.remove(ROOT_CLASS, LOCK_CLASS, "dingtalk-topic-open", "dingtalk-dark");
      document.body?.classList.remove("dingtalk-dark");
      removePanels();
      return;
    }

    // 只要本脚本在跑（含切回原生布局），同步当前颜色模式。
    applySiteColorMode();

    if (getViewMode() === "native") {
      document.documentElement.classList.remove(ROOT_CLASS, LOCK_CLASS, "dingtalk-topic-open");
      removePanels();
      ensureModeFab();
      return;
    }

    injectStyle();
    document.documentElement.classList.add(ROOT_CLASS);
    document.documentElement.classList.toggle("dingtalk-nav2-open", isNav2Open());
    restyleSplash();
    makeFavicon();
    ensureModeFab();
    if (!document.body) return;

    ensureRail();
    ensureRailResizer();
    applyRailWidth(getRailWidth());

    const pathname = location.pathname;
    const isTopic = isTopicPath(pathname);
    const isHome = isHomePath(pathname);
    const supported = isTopic || isHome;

    document.documentElement.classList.toggle(LOCK_CLASS, supported);
    document.documentElement.classList.toggle("dingtalk-topic-open", isTopic);

    if (!supported) {
      // rail 常驻，展开栏为原生侧栏；仅移除中右栏
      document.querySelector(".dingtalk-list-panel")?.remove();
      document.querySelector(".dingtalk-chat-panel")?.remove();
      document.querySelector(".dingtalk-member-panel")?.remove();
      document.documentElement.classList.remove("dingtalk-members-open");
      return;
    }

    ensureListPanel();
    ensureChatPanel();
    ensureListResizer();
    applyListWidth(getListWidth());
    syncListNav();

    if (isTopic) {
      // 进帖子：保留当前会话列表，只更新选中态 + 加载右栏
      if (listState.topics.length && listState.apiPath) {
        syncListActive();
      } else {
        loadList(listState.apiPath || "/latest.json", false);
      }
      loadTopic(topicIdFromPath(pathname));
      syncNewPostsFromDom();
    } else {
      loadList(listApiForPath(pathname, location.search), false);
      renderChatEmpty();
    }
    syncListActive();
  }

  let scheduled = false;
  function scheduleApply() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      applyTheme();
    });
  }

  const scheduleSyncNewPosts = debounce(syncNewPostsFromDom, 600);

  function bootstrap() {
    if (!document.documentElement) {
      setTimeout(bootstrap, 0);
      return;
    }
    injectStyle();
    if (!otherThemeActive()) {
      // document-start 尽早应用用户选择，减少主题闪烁。
      applySiteColorMode();
    }
    if (getViewMode() !== "native" && !otherThemeActive()) {
      document.documentElement.classList.add(ROOT_CLASS);
      restyleSplash();
      makeFavicon(); // document-start 尽早换标，减少未聚焦标签仍显示原 icon
    }

    // 标签重新可见时再刷一次（部分浏览器未聚焦时会缓存旧 favicon）
    if (!window.__dingtalkFaviconVisibilityBound) {
      window.__dingtalkFaviconVisibilityBound = true;
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && getViewMode() !== "native" && !otherThemeActive()) {
          makeFavicon();
        }
      });
    }

    const DINGTALK_UI_SEL = ".dingtalk-list-panel, .dingtalk-chat-panel, .dingtalk-member-panel, .dingtalk-image-viewer, .dingtalk-edit-dialog, .dingtalk-rail, .dingtalk-mode-fab, .dingtalk-theme-menu, #linuxdo-dingtalk-theme";
    const NATIVE_BRIDGE_SEL = "#reply-control, .autocomplete, .autocomplete-container, .d-editor-popup, [data-identifier='emoji-picker'], .tag-chooser";
    const OWN_OR_BRIDGE_SEL = `${DINGTALK_UI_SEL}, ${NATIVE_BRIDGE_SEL}`;
    const observer = new MutationObserver((mutations) => {
      // 下一帧已有 applyTheme 待执行时直接跳过：applyTheme 内部会同步新楼层，无需逐条扫描
      if (scheduled) return;
      // 忽略我们自己面板内部的 DOM 变动，否则点开筛选会立刻触发 applyTheme 回写/闪断
      const external = mutations.some((m) => {
        const t = m.target;
        if (!(t instanceof Element) && !(t instanceof CharacterData)) return true;
        const el = t instanceof Element ? t : t.parentElement;
        if (!el) return true;
        return !el.closest(OWN_OR_BRIDGE_SEL);
      });
      if (external) scheduleApply();
      scheduleSyncNewPosts();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });

    for (const method of ["pushState", "replaceState"]) {
      const original = history[method];
      history[method] = function (...args) {
        const result = original.apply(this, args);
        if (!suppressHistoryApply) scheduleApply();
        return result;
      };
    }
    window.addEventListener("popstate", scheduleApply);
    window.addEventListener("hashchange", scheduleApply);
    document.addEventListener("DOMContentLoaded", scheduleApply, { once: true });
    document.addEventListener("turbo:load", scheduleApply);
    document.addEventListener("page:changed", scheduleApply);

    // 在 window 捕获阶段截断站点快捷键，避免 #/@/Ctrl+K 等按键打开原生弹窗。
    if (!window.__dingtalkComposerShortcutGuardBound) {
      window.__dingtalkComposerShortcutGuardBound = true;
      window.addEventListener("keydown", guardComposerShortcut, true);
    }
    // 定时同步头像通知角标（currentUser 未读数会变）
    if (!window.__dingtalkNotifBadgeTimer) {
      window.__dingtalkNotifBadgeTimer = setInterval(() => {
        if (getViewMode() === "native" || otherThemeActive()) return;
        if (document.hidden) return; // 后台标签页空转直接跳过
        if (!document.querySelector(".dingtalk-rail")) return;
        syncRail();
      }, 15000);
    }

    // ⌘/Ctrl+K → 会话栏搜索（并同步原生 welcome-banner）
    window.addEventListener("keydown", (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if ((e.key || "").toLowerCase() !== "k") return;
      if (getViewMode() === "native" || otherThemeActive()) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "TEXTAREA" || (tag === "INPUT" && e.target.type !== "search")) return;
      e.preventDefault();
      e.stopPropagation();
      const input = document.querySelector(".dingtalk-list-search input") || getNativeSearchInput();
      if (input) {
        input.focus();
        input.select();
      }
    }, true);

    scheduleApply();
  }

  bootstrap();
})();
