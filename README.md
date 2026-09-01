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
- 未读角标、阅读位置记忆、书签、楼层回复定位
- 自定义聊天背景水印、单字 / 九宫格伪装头像
- 与企业微信版 / 飞书版 / IDEA 版外观脚本自动互斥避让，同一时间只启用一套

## 安装

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)（或 Violentmonkey）。
2. 打开 [`linuxdo-dingtalk.user.js`](linuxdo-dingtalk.user.js)，在 GitHub 页面点击 **Raw**，脚本管理器会弹出安装页。
3. 安装后刷新 `https://linux.do/`。

Raw 安装入口：

```text
https://github.com/<你的用户名>/linuxdo-dingtalk-ui/raw/main/linuxdo-dingtalk.user.js
```

> 注意：本项目与 [Blackwindow6/linuxdo-wecom-ui](https://github.com/Blackwindow6/linuxdo-wecom-ui)（企业微信版）互斥。两脚本同时启用时，后激活的一方会自动避让。

## 与上游的差异

本项目 fork 自 linuxdo-wecom-ui v0.5.8 并做了钉钉 7.x 换皮：

| 项 | 上游（企微版） | 本项目（钉钉版） |
|---|---|---|
| 左侧导航 | 162px 文字导航 | 54px 纯图标栏 |
| 会话列表宽 | 304px | 256px |
| 主色 | #1A87FF 系 | #1677FF |
| 本人气泡 | 微信绿 #95EC69 | 浅蓝 #DCEEFF |
| 深色强调 | #338CFF | #1668DC |
| 内部类名 | `.wecom-*` / `--wc-*` | `.dingtalk-*` / `--dt-*` |

由于类名全量改名，**上游更新无法直接 diff 合并**，需手工移植（移植时重点关注 composer 桥接段）。

## 开发

```sh
node --check linuxdo-dingtalk.user.js   # 语法校验
```

设计文档见 [`docs/superpowers/specs/`](docs/superpowers/specs/)。

## 声明

本项目仅改变 Linux DO 的前端外观，不提供钉钉服务，也不隶属于或代表阿里巴巴集团、钉钉或 Linux DO。favicon 为抽象致敬图形，非钉钉官方商标。

## License

MIT © 2026 Richy（原项目 linuxdo-wecom-ui）及本项目贡献者
