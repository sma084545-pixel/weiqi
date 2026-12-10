# 围棋社 · 最新版 0.29.0

**原网址：[打开学习工具](https://sma084545-pixel.github.io/weiqi/)**

联机结束后，可以从复盘所选局面邀请原对手。对方核对盘面并确认后，两人进入新房间继续原执色，原棋谱与结算保留。[联机续弈说明](project/handoff/ONLINE_REVIEW_CONTINUATION.md)

本版加入交互式复盘。在对局结束后打开复盘，拖动棋局滑动条到想讨论的一手，即可落子演示或切换到自由摆棋。同一个历史点可以保存多条变化，也可在变化中再分出子变化。刷新后可从本机棋谱库继续查看。

「从当前盘面继续」默认同屏双人续弈，也可创建变化、与 AI 对弈或进入 AI 辅助训练。原棋谱及联机结果保持完整，当前变化可以单独调用 KataGo 分析。[操作与兼容说明](project/handoff/INTERACTIVE_REVIEW.md)

真实KataGo AI对弈保留轻松/标准/挑战，并新增独立强模型“极致”。极致已配置免费独立服务，实际部署验收见本轮报告。选择执色和5/9/13/19路，正常轮流落子，支持一手/最近回合悔棋、重做、棋局滑动条、本机续玩、JSON/SGF和赛后复盘。四档不对应人类段级位；结束后人工确认死子及面积计分。新着法需联网，不提供真人进行中胜率提示。

学习路线保留12课、37个进阶互动场景和原13路引导实战；课程6之后与首页新增[辅助下棋 / Guided Play](https://sma084545-pixel.github.io/weiqi/#/play/guided)。可选9/13路、逐级提示、局部反馈、本地教学机器人或现有KataGo对手；报告记录实际操作，不作能力评分。原局归档后可从关键局面重试。

自由双人对弈结束后，可手动调用Render上的真实KataGo，分析任一复盘局面并查看数字推荐、候选变化、黑方胜率和预计目差。保留悬浮小棋盘、画中画、最大化、聊天、完整教学、5/9/13/19路、回退和棋局滑动条。包含30道正式题、6个终局、可编辑课件、教具与主持材料；GO-CLUB-AREA-1、schemaVersion1及正式revision保持。

- [学习入口](https://sma084545-pixel.github.io/weiqi/#/home)
- [辅助下棋 · 和AI边下边学](https://sma084545-pixel.github.io/weiqi/#/play/guided)
- [与 AI 下一盘](https://sma084545-pixel.github.io/weiqi/#/play/ai)
- [自由双人对弈](https://sma084545-pixel.github.io/weiqi/#/play/free)
- [本机棋谱库](https://sma084545-pixel.github.io/weiqi/#/play/review)
- [题目挑战](https://sma084545-pixel.github.io/weiqi/#/challenges)
- [教师工具](https://sma084545-pixel.github.io/weiqi/#/teacher)
- [联机状态](https://sma084545-pixel.github.io/weiqi/#/play/online)

旧版用户先保存对局，再点「保存已提交内容并应用」。可在页脚或[版本记录](https://sma084545-pixel.github.io/weiqi/version.json)核对 0.29.0。棋谱及变化保存在当前浏览器，可通过应用的完整备份迁移。

## 联机边界

原网址的[联机双人对弈](https://sma084545-pixel.github.io/weiqi/#/play/online)通过独立HTTPS房间服务器https://weiqi-rooms.onrender.com同步。无需账号或真实姓名；一人建房，另一人输入房间码。免费部署房间是临时数据，休眠、重启或更新后可能重新开房；对局中可保存本机副本/导出。首次唤醒可能约一分钟，稍候重连。GitHub Pages继续提供静态网页，房间服务另在Render运行；本机进度/草稿/反馈不上传。实际验证及边界见[接入说明](ONLINE_SETUP.md)。

## AI 对弈与终局后复盘

[极致使用方法](project/docs/extreme-ai/USAGE.md) · [本轮验收与限制](project/docs/extreme-ai/ACCEPTANCE.md) · [免费部署与回滚](project/docs/extreme-ai/DEPLOYMENT.md)。原三档沿用已有Render KataGo服务，极致采用独立Free服务；API版本2与房间服务保持。没有新增付费资源、账号或默认反馈上传。

## KataGo 终局后复盘

在自由双人对弈结束（认输或双方确认计分）后，使用棋局滑动条选择局面，点击“分析当前复盘局面”。进行中不提供引擎建议。真实Eigen CPU引擎在独立Render服务运行；小模型与少量搜索仅作复盘参考，不改变人工确认的终局结果。首次休眠唤醒可能较慢，按需重试；不自动持续请求。

[部署、模型、限制和回滚](project/docs/katago/DEPLOYMENT.md) · [本次实测](project/docs/katago/ACCEPTANCE.md)。本机进度和反馈不发送，只在主动分析时发送该局起点、着法和贴目。

## 当前源码和工具包

[project/](project/)保存当前可构建源码、题库、材料和交接。从该目录执行：

```sh
pnpm install --frozen-lockfile
pnpm build:pages
pnpm start
# 发布到现有GitHub网站时使用：pnpm build:pages
```

Node版本要求见package.json；默认本机/局域网服务端口4190，Ctrl+C停止。私有runtime-data/凭据/已安装依赖不在仓库。

[历史工具包与可编辑教学材料](https://github.com/sma084545-pixel/weiqi/releases/latest)保留既有版本的构建、材料和交接。0.29.0 的源码和发布构建位于当前主分支，使用与复测说明见[联机续弈交接](project/handoff/ONLINE_REVIEW_CONTINUATION.md)。

当前静态清单PUBLICATION.json、SHA256SUMS.txt；源码清单project/SOURCE_INFO.json。本次课程验收见[课程说明](project/docs/advanced-courses/IMPLEMENTATION.md)、[验收报告](project/docs/advanced-courses/ACCEPTANCE.md)；KataGo验收见project/docs/katago/，先前悬浮棋盘验收在project/docs/floating-fit/。自动化、实体制造与真人教学验证分别记录；不声称提高智商、治疗压力、改善学业或保证CAS认可。第三方许可证随docs和字体目录保留。
