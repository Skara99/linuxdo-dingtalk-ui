# Linux DO · 钉钉 IM 外观

把 [Linux DO](https://linux.do/) 的网页布局换成钉钉 7.x 桌面端风格，同时继续使用原站真实数据、路由、通知与回复能力。

- 当前版本：**0.6.0**（以脚本头 `@version` 为准）
- 用户脚本：[`linuxdo-dingtalk.user.js`](linuxdo-dingtalk.user.js)
- 许可证：MIT

## 特性

- 54px 钉钉式窄图标导航栏 + 256px 会话列表 + 群成员栏
- 钉钉蓝 `#1677FF` 主色，本人消息浅蓝气泡、对方白色气泡
- 浅色 / 深色 / 跟随系统三档模式，深色强调色 `#1668DC`
- 无痕回复框：Enter 发送、Shift+Enter 换行，支持表情、图片粘贴与拖拽上传
- 未读角标、阅读位置记忆、书签、楼层回复定位、已发消息编辑
- 自定义聊天背景水印、单字 / 九宫格伪装头像
- 图片大图预览（滚轮 25%～500% 缩放）
- 与飞书版 / IDEA 版等其他外观脚本自动互斥避让，同一时间只启用一套
- 右上角随时切回 Linux DO 原生视图

## 安装

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)（Chrome / Edge / Firefox）。
2. 打开 [`linuxdo-dingtalk.user.js`](linuxdo-dingtalk.user.js)，在 GitHub 页面点击 **Raw**，脚本管理器会弹出安装页。
3. 安装后刷新 `https://linux.do/`。

Raw 安装入口：

```text
https://github.com/Skara99/linuxdo-dingtalk-ui/raw/master/linuxdo-dingtalk.user.js
```

**更新**：脚本头已内置 `@updateURL` / `@downloadURL`，Tampermonkey 会按其检查周期自动提示更新；也可以随时重开 Raw 链接手动覆盖。

## 操作指南

| 位置 | 操作 |
| --- | --- |
| 左侧头像 | 打开 Linux DO 原生通知与个人菜单（角标同步未读数） |
| 会话栏搜索框 | 同步原站搜索并提交 |
| 会话栏「+」 | 展开或收起原站话题导航 |
| 会话列表顶部 chips | 切换未读 / 单聊 / 群聊等分组筛选 |
| 消息 / 未读 | 切换最新列表与未读列表 |
| 伪装头像按钮 | 把真实头像替换成单字 / 九宫格伪装 |
| 气泡点赞 / 回复 / 书签 / 编辑 | 点赞、收藏、指定回复当前楼层，或编辑本人消息 |
| 气泡上方的回复引用 | 查看原作者、楼层和摘要；点击定位到被回复的消息 |
| 消息 / 置顶 / 群成员头像 | 打开 Linux DO 原版用户资料卡 |
| 顶部书签按钮 | 打开原版话题书签弹窗 |
| 顶部水印按钮 | 设置聊天背景水印文字与开关 |
| 顶部刷新按钮 | 刷新当前话题 |
| 顶部外链图标 | 切换到 Linux DO 原生视图 |
| 左侧栏「深色/浅色模式」 | 一键切换；「外观设置」可选浅色 / 深色 / 跟随系统 |
| 底部输入区 | Enter 发送、Shift+Enter 换行；可粘贴或拖拽图片 |
| 输入区表情按钮 | 打开 Discourse 官方表情面板 |
| 群成员栏 | 读取真实话题参与者，区分群主与普通成员；窄屏自动隐藏 |

切到原生视图后，页面**右下角有蓝色悬浮按钮**，点击切回钉钉视图。

## 快捷键

| 按键 | 功能 |
| --- | --- |
| `Enter` / `Shift + Enter` | 发送 / 换行 |
| `⌘K`（Ctrl+K） | 站内搜索 |
| `Esc` | 关闭图片大图预览 |

## 常见问题（FAQ）

**装好后完全没有效果？**
按顺序检查：
1. linux.do 标签页上，Tampermonkey 图标应显示数字 **1**（无数字 = 脚本没在运行，检查是否安装成功、开关是否打开）
2. 若手动粘贴安装：编辑器里必须**先删光模板**再粘贴，否则会出现两个 `==UserScript==` 头，`@match` 不生效
3. 只支持 Chrome / Edge / Firefox + Tampermonkey；Safari 需使用其他脚本管理器

**之前装过飞书版 / IDEA 版等其他皮肤？**
多套皮肤同时启用会**自动互斥避让**（后激活的一方让位），控制台会输出「检测到 … 主题脚本已启用」警告。请在 Tampermonkey 中只保留一套。

**页面显示的是原版，右下角也没有悬浮按钮？**
可能卡在「原生视图」状态。在 linux.do 控制台（F12 → Console）执行：

```js
localStorage.removeItem("linuxdo-dingtalk-view"),location.reload()
```

> Chrome 控制台默认禁止粘贴代码：先手动输入 `allow pasting` 回车，再粘贴上面的命令。

**控制台出现 `content_main.js` 之类的报错？**
那是其他浏览器扩展的报错，与本脚本无关。

**设置（视图 / 主题 / 宽度）会和其他皮肤脚本互相影响吗？**
不会。本脚本所有本地存储键使用独立的 `linuxdo-dingtalk-*` 前缀。

**会话列表的「单聊 / 群聊」分组是真实的吗？**
是装饰性分组：按话题 ID 奇偶随机分配，不影响任何功能；未读数、回复、定位都是真实数据。

**列表提示「站点拒绝访问（HTTP 403）」？**
多为未登录或站点风控（Cloudflare）人机验证。点列表中的「去原生视图登录 / 验证」按钮，在原生页面完成登录或通过验证后，点右下角蓝色悬浮按钮切回钉钉视图；也可直接点「重试」。

## 项目结构

```text
linuxdo-dingtalk-ui/
├─ src/
│  ├─ theme.css              # 全部皮肤样式（可 lint、可高亮）
│  ├─ pure.js                # 纯函数：escapeHtml / 路由解析 / 伪随机等，node --test 直接单测
│  └─ main.js                # 主体逻辑（DOM、网络、面板编排）
├─ tests/pure.test.mjs        # 纯函数单测（node:test，零依赖）
├─ build.mjs                 # 零依赖构建：src/ → 单文件 linuxdo-dingtalk.user.js
├─ linuxdo-dingtalk.user.js   # 唯一交付物：构建产物（随 src 一起提交）
├─ .github/workflows/ci.yml   # CI：构建 + 语法校验 + 单测 + 产物同步检查
├─ README.md
├─ LICENSE                     # MIT
└─ snapshot/                   # 截图
```

## 开发

```sh
node build.mjs                        # 构建单文件用户脚本
node --check linuxdo-dingtalk.user.js # 语法校验
node --test tests                     # 纯函数单测
npm run check                         # 三合一
```

改完 `src/` 后必须重新构建并连同产物一起提交，CI 会用 `git diff --exit-code` 拦截忘了重新构建的提交。版本号与下载地址只改 `package.json`（`version` / `downloadUrl`），构建时自动注入脚本头。

## 更新日志

- **0.6.2** — 403 时不再强制 3 秒后自动切回原生视图（会把用户留在原生视图、看起来像皮肤失效）：改为「重试」与「去原生视图登录 / 验证」两个按钮，由用户决定切换时机
- **0.6.1** — 修复列表接口被站点拒绝（HTTP 403）：GET 请求补齐 `X-Requested-With` / `Discourse-Present` 头，与站点自身 AJAX 完全同形；遇 403 给出可操作提示
- **0.6.0** — 工程化重构与性能优化：源码拆分为 `src/`（theme.css + pure.js + main.js）+ 零依赖 `build.mjs`，交付物仍是单文件脚本；新增 node:test 纯函数单测与 GitHub Actions CI；脚本头内置 `@updateURL`/`@downloadURL`（Tampermonkey 自动检查更新）与 `@noframes`（iframe 双保险）；主 MutationObserver 合并选择器并在待渲染帧直接跳过、composer 等待观察范围缩小到 `#reply-control`；`api()` 增加 15s 超时与一次重试；角标定时器后台标签页跳过；删除飞书 fork 残留的 strip / titlebar 死代码；快照图压缩 66%
- **0.5.8.1** — 首个钉钉版：全量换肤（类名 / token / 图标栏 / 配色 / favicon）、与其他外观脚本互斥避让、独立的 localStorage 前缀；修复启动时栏宽被钳制到 138px 的问题

## 声明

本项目仅改变 Linux DO 的前端外观，不提供钉钉服务，也不隶属于或代表阿里巴巴集团、钉钉或 Linux DO。favicon 为抽象致敬图形，非钉钉官方商标。

## License

MIT
