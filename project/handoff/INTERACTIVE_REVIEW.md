---
taskId: INTERACTIVE_REVIEW
schemaVersion: 1
id: HANDOFF-INTERACTIVE-REVIEW
revision: 1
rulesetId: GO-CLUB-AREA-1
baseVersion: 0.27.2
baseCommit: 8713fe22f5d156ce5ed0674aad428c85a87955ae
resultVersion: 0.28.0
date: 2026-12-10
---

# 交互式复盘、双人续弈与多分支棋谱

## 使用

在同屏双人、AI 或辅助下棋的对局页点击「打开交互复盘」。联机对局结束后也有此入口。拖动棋局滑动条并点击空交叉点，可从这个局面开始演示。选择「创建变化」可先建分支再落子。侧栏保留每条路线和它的起点，可以切换、重命名或确认删除整条子树。「返回主线」返回当前变化所属的原局起点。

「从当前盘面继续」提供四种方式，预选双人续弈。双人续弈在当前设备进行，双方可以停手、核对死子和中立点并确认计分，也可以认输。返回原始棋谱后，续弈仍可从变化侧栏打开。原对局的继续操作入口与保存区独立保留。

「自由摆棋」单独保存黑子、白子和擦除操作。基于摆棋开始规则对弈时，可选先行颜色，起点须通过无气棋块检查。新历史从验证后的棋形起算。正常历史分支沿用原贴目、轮次、提子、停手和位置超级劫历史。若从终局确认或正式结束位置继续，规则引擎只在续弈副本中恢复对弈阶段。

「本机棋谱库」提供原局和变化的独立访问入口。可以打开旧版导出的完整棋局 JSON。应用的「离线与本机数据」完整备份包含变化树及其保存状态。

## 修改范围

| 文件 | 实现 |
| --- | --- |
| `src/features/game-review/ReviewActions.tsx`、`ReviewWorkspace.tsx`、`ReviewWorkspace.css` | 复盘入口、可下棋的工作区、局面状态、续弈操作、计分与分支切换。 |
| `src/features/game-review/ContinuationDialog.tsx`、`VariationList.tsx`、`ReviewLibrary.tsx`、`OriginalReviewReport.tsx` | 四种续弈选项、层级列表、本机棋谱库和原局 AI 总结。 |
| `src/features/game-review/model.ts`、`variations.ts`、`storage.ts` | 稳定的父分支和分叉步数、分支后缀重放、旧会话迁移和持久化。 |
| `src/core/rules/engine.ts`、`src/core/rules/contract.ts` | 从已验证的状态截取历史前缀和用原引擎重放着法。 |
| `src/core/persistence.ts`、`src/core/unified-persistence.ts` | 使用 IndexedDB 事务比较版本后写入，避免旧标签页覆盖新变化。 |
| `src/components/GameTimeline.tsx`、`src/features/full-game/FullGame.tsx`、`src/features/learning-hub/` | 复用原滑动条、删除确认焦点和棋谱库路由。 |
| `src/features/ai-game/AiGame.tsx`、`src/features/guided-play/`、`src/features/katago-review/`、`src/core/analysis/contract.ts` | 在变化中复用 AI 和辅助训练，并把分析结果绑定到分支和所选局面。 |

源代码可按补丁应用到指定 Git 基线。程序、内容和联机协议维持原有 GO-CLUB-AREA-1 和 schemaVersion 1。新复盘记录使用 `events-v1` 保存原局起点与真实事件，并保存每条变化的操作后缀。旧 `GameReview` 与 `GameState` 仍可读取。旧 AI 和辅助训练分支会先比较源局、贴目、起点及走子前缀，验证后纳入树。不可重放的旧会话显示提示，原始存储保留。旧版应用读取新变化树需要升级。

手数显示按落子和停手计数。滑动条沿用有效操作步数，因此还会定位恢复、认输及计分确认。分支的悔棋和重做沿该分支游标移动。若从过去另下一手，系统保存新子变化，原有路线及引用照常可打开。

联机原局使用服务器的已确认棋谱。续弈在客户端另外保存，房间连接和聊天继续由原协议管理。

## AI 分析与兼容

AI 复盘的 HTTP 格式沿用现有服务。分支分析发送真实着法至被选步数，必要时在临时请求尾部补终止操作，满足现有服务的完整对局校验。分析索引位于这些尾部操作之前，KataGo 只搜索选中盘面。尾部操作不会保存到对局，界面也不会据此显示胜负。切换分支或步数会取消旧请求并清掉旧标记。

正式网站沿用 GitHub Pages 的主分支根目录，由 `pnpm build:pages` 生成已配置服务地址的静态资源。本机棋谱随浏览器来源保存，可使用完整备份迁移。AI 着法和分析依赖已配置的 KataGo 服务。从指定盘面邀请原对手开房属于后续功能。

## 复测入口

- `pnpm check` 完成单元测试、题库完整性、前后端构建、随软件提供的规则引擎和容量验证。联机和旧 AI 界面回归分别可用 `pnpm test:online-browser` 与 `pnpm exec playwright test --config playwright.katago.config.ts --workers=1`。
- 浏览器脚本位于 `scripts/interactive-review-browser.cjs` 与 `scripts/interactive-review-online.cjs`。前者从新开同屏对局下出真实劫形，依次验证变化树、重开、原局和分支分析、双人及 AI/辅助续弈。运行时配置可用的本机 KataGo。后者使用两个独立浏览器上下文连接本机房间，比较续弈前后的真实 WebSocket 操作数。
- 发布版复测复用同屏与联机专项脚本，配合正式网址的 `version.json` 和 `PUBLICATION.json` 核对静态构建。服务仍使用既有部署配置。
