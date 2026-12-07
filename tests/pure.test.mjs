import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AVATAR_COLORS,
  escapeHtml,
  debounce,
  avatarColor,
  avatarLetter,
  formatTime,
  formatClock,
  normalizeUsername,
  normalizeUserId,
  booleanFlag,
  isTopicPath,
  topicRouteFromPath,
  topicIdFromPath,
  postNumberFromPath,
  mulberry32,
  seededShuffle
} from "../src/pure.js";

/* ---------- escapeHtml ---------- */

test("escapeHtml 覆盖五个危险字符", () => {
  assert.equal(escapeHtml(`<a href="x">&'</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
});

test("escapeHtml 对空值与非字符串安全", () => {
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(123), "123");
  assert.equal(escapeHtml("纯中文无特殊字符"), "纯中文无特殊字符");
});

/* ---------- debounce ---------- */

test("debounce 只执行最后一次调用", async () => {
  let calls = [];
  const fn = debounce((v) => calls.push(v), 20);
  fn(1);
  fn(2);
  fn(3);
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(calls, [3]);
});

/* ---------- 头像工具 ---------- */

test("avatarLetter 取首字母并大写", () => {
  assert.equal(avatarLetter("alice"), "A");
  assert.equal(avatarLetter("Bob"), "B");
  assert.equal(avatarLetter("小明"), "小");
  assert.equal(avatarLetter(""), "?");
});

test("avatarColor 确定性且落在调色板内", () => {
  for (const name of ["alice", "bob", "小明", "", "?"]) {
    const color = avatarColor(name);
    assert.ok(AVATAR_COLORS.includes(color), `${name} -> ${color} 不在调色板`);
    assert.equal(avatarColor(name), color);
  }
  // 不同名字应能散列出不同颜色（不强制，但至少这两组不同）
  assert.ok(new Set(["alice", "bob", "carol"].map(avatarColor)).size >= 2);
});

/* ---------- 格式化 ---------- */

test("formatTime 刚刚 / N 分钟前 / 空 / 非法输入", () => {
  const realNow = Date.now;
  const now = Date.parse("2026-12-07T12:00:00Z");
  Date.now = () => now;
  try {
    assert.equal(formatTime(""), "");
    assert.equal(formatTime("not-a-date"), "");
    assert.equal(formatTime(new Date(now - 30e3).toISOString()), "刚刚");
    assert.equal(formatTime(new Date(now - 5 * 60e3).toISOString()), "5 分钟前");
  } finally {
    Date.now = realNow;
  }
});

test("formatTime 年内用 月-日，跨年用完整日期", () => {
  const realNow = Date.now;
  Date.now = () => Date.parse("2026-12-07T12:00:00Z");
  try {
    // 12:00Z 在任何 [-11,+12] 时区都是当天，日期断言与运行时区无关
    assert.equal(formatTime("2026-06-05T12:00:00Z"), "6-05");
    assert.equal(formatTime("2020-01-05T12:00:00Z"), "2020-1-5");
  } finally {
    Date.now = realNow;
  }
});

test("formatClock 输出 月日 时:分（本地构造，随时区无关）", () => {
  const d = new Date(2026, 11, 7, 9, 5); // 本地 2026-12-07 09:05
  assert.equal(formatClock(d.toISOString()), "12月7日 09:05");
});

/* ---------- 归一化 ---------- */

test("normalizeUsername 去掉 @、trim、转小写", () => {
  assert.equal(normalizeUsername("@Foo "), "foo");
  assert.equal(normalizeUsername("Bar"), "bar");
  assert.equal(normalizeUsername(null), "");
});

test("normalizeUserId trim、转小写、空值成空串", () => {
  assert.equal(normalizeUserId(" AbC "), "abc");
  assert.equal(normalizeUserId(123), "123");
  assert.equal(normalizeUserId(""), "");
});

test("booleanFlag 认 true/1/'1'/' true '，其余为假", () => {
  for (const v of [true, 1, "1", " True "]) assert.equal(booleanFlag(v), true, String(v));
  for (const v of [false, 0, "0", "false", undefined, null, ""]) assert.equal(booleanFlag(v), false, String(v));
});

/* ---------- 路由解析 ---------- */

test("topicRouteFromPath 解析 /t/:slug/:id(/:post) 与 /t/:id(/:post)", () => {
  assert.deepEqual(topicRouteFromPath("/t/slug/123/4"), { topicId: 123, postNumber: 4, slug: "slug" });
  assert.deepEqual(topicRouteFromPath("/t/123"), { topicId: 123, postNumber: 0, slug: "" });
  assert.deepEqual(topicRouteFromPath("/t/123/9"), { topicId: 123, postNumber: 9, slug: "" });
  assert.deepEqual(topicRouteFromPath("/t/slug-only"), { topicId: null, postNumber: 0, slug: "slug-only" });
  assert.deepEqual(topicRouteFromPath("/latest"), { topicId: null, postNumber: 0, slug: "" });
  assert.deepEqual(topicRouteFromPath(""), { topicId: null, postNumber: 0, slug: "" });
});

test("topicIdFromPath / postNumberFromPath 是路由解析的薄封装", () => {
  assert.equal(topicIdFromPath("/t/slug/77/3"), 77);
  assert.equal(postNumberFromPath("/t/slug/77/3"), 3);
  assert.equal(topicIdFromPath("/latest"), null);
  assert.equal(postNumberFromPath("/latest"), 0);
});

test("isTopicPath 只认 /t/ 前缀", () => {
  assert.equal(isTopicPath("/t/slug/1"), true);
  assert.equal(isTopicPath("/t"), false);
  assert.equal(isTopicPath("/latest"), false);
});

/* ---------- 伪随机 ---------- */

test("mulberry32 同种子同序列，值域 [0,1)", () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  const seqA = [a(), a(), a()];
  const seqB = [b(), b(), b()];
  assert.deepEqual(seqA, seqB);
  for (const v of seqA) assert.ok(v >= 0 && v < 1);
  assert.notDeepEqual(seqA, [mulberry32(43)(), mulberry32(43)(), mulberry32(43)()]);
});

test("seededShuffle 同种子同排列，元素不丢", () => {
  const arr = ["a", "b", "c", "d", "e", "f"];
  const s1 = seededShuffle(arr, 7);
  const s2 = seededShuffle(arr, 7);
  assert.deepEqual(s1, s2);
  assert.deepEqual([...s1].sort(), [...arr].sort());
  assert.deepEqual(arr, ["a", "b", "c", "d", "e", "f"]); // 原数组不被修改
});
