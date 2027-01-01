# 围棋社 · 0.31.1

**[直接进入三十课](https://sma084545-pixel.github.io/weiqi/#/route)**　·　[下载应用与源码](https://github.com/sma084545-pixel/weiqi/releases/tag/v0.31.1-pages.1)　·　[使用指南](project/handoff/CURRICULUM_031.md)

这是一套中文围棋社团教学工具，可以自己练习、两人共用一盘棋，或在教师视图中选择整节活动。学习进度、错题笔记、原谱和训练卡保存在当前浏览器。

| 想做什么 | 入口 |
|---|---|
| 从第一课开始或跳到指定主题 | [学习路线](https://sma084545-pixel.github.io/weiqi/#/route) · [连接与切断](https://sma084545-pixel.github.io/weiqi/#/learn/connection) |
| 按难度、题集或标签练习 | [653 道主库题](https://sma084545-pixel.github.io/weiqi/#/challenges) · [错题本](https://sma084545-pixel.github.io/weiqi/#/challenges?review=mistakes) |
| 练习收官和数子 | [60 道官子与形势判断](https://sma084545-pixel.github.io/weiqi/#/learn/endgame) |
| 对照原谱猜下一手 | [15 盘棋局精讲](https://sma084545-pixel.github.io/weiqi/#/learn/games) · [复盘训练本](https://sma084545-pixel.github.io/weiqi/#/learn/notebook) |
| 自己下棋或与同伴练习 | [双人对弈](https://sma084545-pixel.github.io/weiqi/#/play/free) · [辅助下棋](https://sma084545-pixel.github.io/weiqi/#/play/guided) · [AI 对弈](https://sma084545-pixel.github.io/weiqi/#/play/ai) · [联机房间](https://sma084545-pixel.github.io/weiqi/#/play/online) |
| 带社团活动、展示和备课 | [12 个社团专题](https://sma084545-pixel.github.io/weiqi/#/learn/club) · [教师视图](https://sma084545-pixel.github.io/weiqi/#/teacher) · [本机棋谱库](https://sma084545-pixel.github.io/weiqi/#/play/review) |

## 这次更新

精修前 12 课和 37 个进阶场景，补齐第 13–30 课。新增 15 个连接场景、38 组拓展棋图、148 道五层精讲和 89 个全局停看点。试下后可对照原谱、保存训练卡，再重放自己当时的选择。保留 GO-CLUB-AREA-1、schemaVersion 1 及原题修订号。

首次打开旧版时，先在[离线与本机数据](https://sma084545-pixel.github.io/weiqi/#/teacher/offline-data)导出备份，检查更新并选择「保存已提交内容并应用」。无需清空浏览器数据。网站和本机地址分别保存记录，恢复备份会替换当前站点的记录。

## AI 响应与排队

点击[AI 对弈](https://sma084545-pixel.github.io/weiqi/#/play/ai)选择难度。标准、挑战和极致可用快速开局，命中时不需要联网搜索。未收录的局面使用原模型搜索，极致对弈每手搜索预算约 8 秒，深度复盘仍保留 30 秒。实际用时还包括服务启动、排队和网络时间。服务繁忙时会提示剩余等待时间，最多自动重试两次，随时可以暂停。

## 选择下载包

- Apple 芯片 Mac 使用 **Weiqi-0.31.1-Mac-arm64.zip**。解压后双击「启动围棋社.command」，本机双引擎和运行环境随包提供。
- 已安装 Node.js 的电脑使用 [轻量运行版](https://github.com/sma084545-pixel/weiqi/releases/download/v0.31.1-pages.1/go-club-0.31.1-pages.1-app.zip)。进入解压后的 `go-club` 目录，Chrome 等浏览器执行 `node dist-server/server.mjs`，打开 http://127.0.0.1:4190/ 。只在信任的局域网使用，关闭服务按 Control + C。
- Safari / WebKit 限制访问 4190。请在同一目录执行 `node start-webkit.mjs`，打开 http://127.0.0.1:4191/ 。兼容入口支持本机房间、云端 AI 对弈与自动复盘。换地址前先备份旧进度，详见[轻量版说明](packaging/light/先读我.md)。
- 静态站点包 **Weiqi-0.31.1-web.zip** 含当前网页及离线资源。GitHub 自动提供的 Source code 包含整个仓库，在 [project/](project/) 内编译。旧 [source/](source/) 只保留历史分卷。

网页的公网房间、KataGo 对弈和引擎分析依赖独立服务，可以从等待提示中查看重试进度。课程、同屏双人、本地教学机器人、题库和手动复盘不依赖云端。模型建议仅用于练习，未按人类段位标定。

## 从源码构建

在 project 目录使用 package.json 指定的 Node.js 与 pnpm 版本。

```sh
pnpm install --frozen-lockfile
pnpm build:engine
pnpm exec vitest run
pnpm build:pages
pnpm start
```

[发布清单](PUBLICATION.json) · [网页校验值](SHA256SUMS.txt) · [源码清单](project/SOURCE_INFO.json) · [题库来源](project/content/practice/README.md) · [交互复盘](project/handoff/INTERACTIVE_REVIEW.md) · [联机续弈](project/handoff/ONLINE_REVIEW_CONTINUATION.md) · [部署说明](RENDER_SETUP.md)
