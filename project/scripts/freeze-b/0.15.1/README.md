# 冻结 B 原件与现行版本的对照

`pnpm verify:freeze` 调用 `scripts/verify-current-freeze.mjs`。它在临时目录中重建历史快照，逐项核对原清单中的 474 份文件，再运行快照内原封不动的 `scripts/verify-content-freeze.mjs`。无论通过或失败，脚本都会删除临时快照。

两份 2026 年 9 月 19 日的交付归档独立核对通过，内含的 `handoff/CONTENT_FREEZE.json` 与当前仓库逐字节相同。原件取自第一份归档的 `go-club/` 目录。

| 原始文件 | SHA-256 |
|---|---|
| go-club-FREEZE-B-0.15.1-full.zip | `3ed671dcff1b030bd7ab8873e7746b2c6d95e9086b6f2c54941e5f1ec68e3e34` |
| go-club-FREEZE-B-content-20260919-01.zip | `df50b2cd903d7d30ddd37fe6f0234719ad12031bf7360cbf38bf186f6e936b19` |
| handoff/CONTENT_FREEZE.json | `94ae85ce048b83ff73d8b2ef080665175e5f285904dd89bb7be5ca906d865324` |

- 441 项直接读取工作树，包含全部正式题面、终局、图示、教材、规则说明和结构定义。正式目录内多出的题目或终局 JSON 也会触发失败。
- 14 项随项目演进的源文件和文档使用 `original/原路径.gz` 还原历史字节。现行文件仍须逐一符合 `current-sha256.json`。
- 19 项生成文件使用 `original/engine/相对路径.gz` 还原历史字节。Git 源码不含 `dist-engine/`。如该目录存在，必须完整核对全部 19 项，其中 12 项沿用历史摘要，7 项使用已审核的现行摘要。正式验收先执行 `pnpm build:engine`。
- `current-sha256.json` 只列出 0.31.1 与 0.15.1 摘要不同的 21 项。后续修改这些文件时，须先审查修改，再同步现行摘要及包装器中的对照表摘要。不得用现行文件覆盖历史原件或更新旧清单。
- `pnpm verify:t16-freeze` 独立验证工作树中的 201 份受保护文件。文件核验不代替棋规测试、专业审题或课堂试用。
