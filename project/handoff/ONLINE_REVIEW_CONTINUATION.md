---
taskId: ONLINE_REVIEW_CONTINUATION
id: HANDOFF-ONLINE-REVIEW-CONTINUATION
schemaVersion: 1
revision: 1
rulesetId: GO-CLUB-AREA-1
baseVersion: 0.28.0
baseCommit: e16351358e054d03f7d3325c32a2d71be484fbe9
resultVersion: 0.29.0
---

# 邀请原对手联机续弈

联机对局结束后，在房间打开交互复盘并定位所需盘面。打开「从当前盘面继续」，选择「邀请原对手联机续弈」并发送。原对手可查看起点和先行方，再确认或拒绝。确认后双方各点「加入新续弈房间」，保留原来执色。通过「返回原房间」重新查看原棋谱和胜负，再从原房间重返已确认的续弈。

邀请可从原棋谱或继承原历史的行棋变化发起。自由摆棋从独立局面起算，无法继承原房间的劫历史。新房沿用真实着法、轮次、贴目和位置超级劫。若选择已结算的末步，续弈单独恢复到对弈阶段。继承的历史可回看，双方悔棋仅撤回在新房间追加的动作。待确认邀请五分钟内有效。

## 改动和数据兼容

- `server/rooms.ts` 在房间的既有事务队列中处理邀请、核对另一座位、创建新房和切换房间。已接受的新房写入同一房间存档。原房间仍保有自己的标识、修订、着法与结果。
- `server/http.ts` 和 `src/features/online-game/protocol.ts` 增加 `reviewContinuation: 1` 能力，继续使用协议版本 1。旧客户端继续普通联机，新邀请只发送给已启用该能力的原房间座位。背后的存档允许缺少续弈字段，能读取旧普通房间。
- `src/features/online-game/continuation.ts` 将共同历史的位置与少量后续着法传给服务器，按同一围棋内核重放。浏览器无需上传棋盘快照或自报胜负。
- `src/features/online-game/` 和 `src/features/game-review/` 接入邀请预览、确认、加入及返回。浏览器会话为原房和续弈房分别保存座位恢复凭据。
- `tests/online/server.test.ts` 与 `scripts/online-continuation-browser.mjs` 覆盖拒绝、两席校验、开新房、超级劫、同步、返回、刷新及存档重载。规则、正式题、锁文件和现有服务地址沿用。

## 复测与发布

- 完整检查使用 `pnpm check`，普通联机回归使用 `pnpm test:online-browser`。
- 运行 `pnpm build:pages` 后，把静态构建发布到 GitHub Pages 原地址。在现有 Render 服务 `weiqi-rooms` 手动部署同一个主分支提交。只有服务的健康接口实际报告 `reviewContinuation: 1` 后，正式网页才开启该功能。
- 在本机或正式站执行 `node scripts/online-continuation-browser.mjs <网站根地址> <证据目录>`，使用独立 Chromium 和 WebKit 浏览器。正式测试应观察到原 Render 服务的真实 WSS 连接。
- 继续沿用 Render 免费服务的临时房间和浏览器会话座位。维护、重启或休眠后可通过已保存的本机棋谱回看，房间仍存在时才能继续原联机席位。
