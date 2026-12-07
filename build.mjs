#!/usr/bin/env node
// 零依赖构建：src/pure.js + src/theme.css + src/main.js → linuxdo-dingtalk.user.js
// 用法：node build.mjs   （package.json 的 version/downloadUrl 是唯一配置来源）
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(root, p), "utf8");
const pkg = JSON.parse(read("package.json"));

const pure = read("src/pure.js").replace(/^(\s*)export /gm, "$1");
const css = read("src/theme.css").trimEnd();
const main = read("src/main.js").trimEnd();

// ---- 一致性守卫：拆分约定不被后人破坏 ----
const rootClass = main.match(/const ROOT_CLASS = "([^"]+)"/)?.[1];
if (!rootClass) throw new Error("main.js 中找不到 ROOT_CLASS 常量");
if (!css.includes(`.${rootClass}`)) throw new Error(`theme.css 缺少 .${rootClass} 根类名，两处需保持一致`);
if (css.includes("${")) throw new Error("theme.css 残留未解析的 \${} 插值");
const lockClass = main.match(/const LOCK_CLASS = "([^"]+)"/)?.[1];
if (lockClass && !css.includes(`.${lockClass}`)) throw new Error(`theme.css 缺少 .${lockClass} 锁定类名`);
for (const name of [
  "escapeHtml", "debounce", "avatarColor", "avatarLetter", "formatTime", "formatClock",
  "normalizeUsername", "normalizeUserId", "booleanFlag", "isTopicPath", "topicRouteFromPath",
  "topicIdFromPath", "postNumberFromPath", "mulberry32", "seededShuffle"
]) {
  if (new RegExp(`(^|\\n)\\s*function ${name}\\(`).test(main)) {
    throw new Error(`main.js 重复声明了纯函数 ${name}——它应只存在于 src/pure.js`);
  }
}
if (!/THEME_CSS/.test(main)) throw new Error("main.js 未引用 THEME_CSS（injectStyle 应设置 style.textContent = THEME_CSS）");

// ---- userscript 头：版本与下载地址来自 package.json ----
const downloadUrl = pkg.downloadUrl;
const homepageUrl = downloadUrl
  ? downloadUrl.replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/raw\/.*$/, "https://github.com/$1")
  : "";
const banner = [
  "// ==UserScript==",
  "// @name         Linux DO · 钉钉 IM 外观",
  "// @namespace    https://linux.do/",
  `// @version      ${pkg.version}`,
  "// @description  将 Linux DO 换成钉钉 7.x 桌面端风格；支持浅色/深色/跟随系统，并保留原站交互。",
  "// @author       linuxdo-dingtalk-ui contributors",
  "// @match        https://linux.do/*",
  "// @icon         https://linux.do/favicon.ico",
  "// @noframes",
  "// @grant        none",
  ...(downloadUrl ? [`// @updateURL    ${downloadUrl}`, `// @downloadURL  ${downloadUrl}`] : []),
  ...(homepageUrl ? [`// @homepageURL  ${homepageUrl}`] : []),
  "// @license      MIT",
  "// @run-at       document-start",
  "// ==/UserScript=="
].join("\n");

const out = `${banner}

(function () {
  "use strict";

  // @noframes 双保险：即使脚本管理器忽略该指令，iframe 内也不启动整套 UI。
  if (window.top !== window.self) return;

${pure.trim()}

  /* ============================== 主题样式（构建时从 src/theme.css 内联） ============================== */

  const THEME_CSS = ${JSON.stringify(css + "\n")};

${main}
})();
`;
writeFileSync(join(root, "linuxdo-dingtalk.user.js"), out);
console.log(`built linuxdo-dingtalk.user.js  v${pkg.version}  ${(Buffer.byteLength(out) / 1024).toFixed(1)}KB`);
