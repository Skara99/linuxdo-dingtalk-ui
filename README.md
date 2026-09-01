# Linux DO · 钉钉 IM 外观

把 [Linux DO](https://linux.do/) 的网页布局换成钉钉 7.x 桌面端风格，同时继续使用原站真实数据、路由、通知与回复能力。

- 当前版本：**0.5.8.1**（fork 基线：上游 v0.5.8）
- 用户脚本：[`linuxdo-dingtalk.user.js`](linuxdo-dingtalk.user.js)
- 许可证：MIT（保留原作者 Richy 署名）

## 特性

- 54px 钉钉式窄图标导航栏 + 256px 会话列表 + 群成员栏
- 钉钉蓝 `#1677FF` 主色，本人消息浅蓝气泡、对方白色气泡
- 浅色 / 深色 / 跟随系统三档模式，深色强调色 `#1668DC`
- 无痕回复框：Enter 发送、Shift+Enter 换行，支持表情、图片粘贴与拖拽上传
- 未读角标、阅读位置记忆、书签、楼层回复定位、已发消息编辑
- 自定义聊天背景水印、单字 / 九宫格伪装头像
- 图片大图预览（滚轮 25%～500% 缩放）
- 与企业微信版 / 飞书版 / IDEA 版外观脚本自动互斥避让，同一时间只启用一套
- 右上角随时切回 Linux DO 原生视图

## 安装

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)（Chrome / Edge / Firefox）。
2. 打开 [`linuxdo-dingtalk.user.js`](linuxdo-dingtalk.user.js)，在 GitHub 页面点击 **Raw**，脚本管理器会弹出安装页。
3. 安装后刷新 `https://linux.do/`。

Raw 安装入口：

```text
https://github.com/<你的用户名>/linuxdo-dingtalk-ui/raw/main/linuxdo-dingtalk.user.js
```

**更新**：重新打开 Raw 链接 → Tampermonkey 会显示「重新安装」，点击即覆盖更新。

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

**之前装过企业微信版 / 飞书版 / IDEA 版皮肤？**
多套皮肤同时启用会**自动互斥避让**（后激活的一方让位），控制台会输出「检测到 … 主题脚本已启用」警告。请在 Tampermonkey 中只保留一套。

**页面显示的是原版，右下角也没有悬浮按钮？**
可能卡在「原生视图」状态。在 linux.do 控制台（F12 → Console）执行：

```js
localStorage.removeItem("linuxdo-dingtalk-view"),location.reload()
```

> Chrome 控制台默认禁止粘贴代码：先手动输入 `allow pasting` 回车，再粘贴上面的命令。

**控制台出现 `content_main.js` 之类的报错？**
那是其他浏览器扩展的报错，与本脚本无关。

**设置（视图 / 主题 / 宽度）和企微版会互相影响吗？**
不会。本脚本所有本地存储键使用独立的 `linuxdo-dingtalk-*` 前缀。

## 与上游的差异

本项目 fork 自 [Blackwindow6/linuxdo-wecom-ui](https://github.com/Blackwindow6/linuxdo-wecom-ui) v0.5.8 并做了钉钉 7.x 换皮：

| 项 | 上游（企微版） | 本项目（钉钉版） |
| --- | --- | --- |
| 左侧导航 | 162px 文字导航 | 54px 纯图标栏 |
| 会话列表宽 | 304px | 256px |
| 主色 | #1A87FF 系 | #1677FF |
| 本人气泡 | 微信绿 #95EC69 | 浅蓝 #DCEEFF |
| 深色强调 | #338CFF | #1668DC |
| 内部类名 | `.wecom-*` / `--wc-*` | `.dingtalk-*` / `--dt-*` |

由于类名全量改名，**上游更新无法直接 diff 合并**，需手工移植（移植时重点关注 composer 桥接段）。

## 项目结构

```text
linuxdo-dingtalk-ui/
├─ linuxdo-dingtalk.user.js   # 唯一交付物：油猴脚本（无构建步骤）
├─ README.md
├─ LICENSE                     # MIT，保留原作者署名
├─ docs/superpowers/specs/     # 设计文档
└─ snapshot/                   # 截图（待补）
```

## 开发

```sh
node --check linuxdo-dingtalk.user.js   # 语法校验
```

设计文档见 [`docs/superpowers/specs/`](docs/superpowers/specs/)。

## 更新日志

- **0.5.8.1** — 首个钉钉版：全量换皮（类名 / token / 图标栏 / 配色 / favicon）、与上游企微版互斥避让、独立的 localStorage 前缀；修复启动时栏宽被钳制到 138px 的问题
- **0.5.8** — 上游基线（linuxdo-wecom-ui）

## 声明

本项目仅改变 Linux DO 的前端外观，不提供钉钉服务，也不隶属于或代表阿里巴巴集团、钉钉或 Linux DO。favicon 为抽象致敬图形，非钉钉官方商标。

## License

MIT © 2026 Richy（原项目 linuxdo-wecom-ui）及本项目贡献者
