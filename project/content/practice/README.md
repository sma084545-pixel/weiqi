# 围棋社拓展题库 0.30.0

打开[互动挑战题](https://sma084545-pixel.github.io/weiqi/#/challenges)，可以按题号、关键词、题集、难度、考点、标签、棋盘、作答方式、类别和本机进度筛选。空格表示同时匹配。试试「入门 角部做活」「高阶 对杀」「倒扑」或「GGG-E042」。可从筛选结果中抽题。进入一道题时锁定这批题的顺序，最后一题结束后回到列表。进度随题号与修订号保存，仅在当前浏览器中使用。

## 数量和难度

| 题集 | 入门 | 基础 | 进阶 | 提高 | 高阶 | 合计 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 社团原题 | 10 | 19 | 1 | 0 | 0 | 30 |
| 实战读图 | 24 | 36 | 0 | 0 | 0 | 60 |
| 角部死活 | 196 | 115 | 72 | 0 | 0 | 383 |
| 每周棋题 | 0 | 0 | 60 | 60 | 60 | 180 |
| 合计 | 230 | 170 | 133 | 60 | 60 | 653 |

五档用于安排练习。原题保留原始三档和修订记录，目录映射为前三级。角部练习按原题集黑方主线计算深度分组，每周棋题按原题集难度分组。变例长短可能不同。分级没有对应业余段位。教师在本机发布的练习另计。原有课堂、纸卡和合作挑战仍使用原版 30 道题及其固定编号。

## 来源与许可

- GGG、READ 源自 David Ormerod、An Younggil / Go Game Guru 的 [Weekly Go Problems](https://github.com/gogameguru/go-problems/tree/eee12b2e39d59dbe81a8b9eaa7d4f103978d9224/weekly-go-problems)。[原许可](https://github.com/gogameguru/go-problems/blob/eee12b2e39d59dbe81a8b9eaa7d4f103978d9224/LICENSE)。这部分棋形、解答、题名、提示、标签和读图改编题按 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) 非商业共享。GGG 保留原始棋形和明确标注的正解，另编中文题名、标签与提示。READ 仅使用另一批棋形，另设局部问题并计算全部合法答案。尾码 E、I、H 分别指 easy、intermediate、hard，数字为 SGF 序号。中级原谱第 50 题未采用。
- XT 源自 omer-faruq 的 [XTOS Go problems](https://github.com/omer-faruq-xteink/touch-licorice-apps/tree/126ae023ac8a700a55ed5793ef633aea8beedb43/apps/tsumego)。原题为程序生成的角部练习。选取棋形及变化，补充目标标记和中文提示，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 共享。B、I、A 分别对应 beginner、intermediate、advanced，数字为原文件行号。
- 页面各题附原题链接。上述许可分属对应记录，原作者没有为本站改编或审题背书。题库由程序校验，未作逐题人工专业复审。

## 判题范围

- 所有新增棋图均保留完整的十九路坐标。局部视图包含全部初始棋子、作答点和保留的变化。延伸到图框的线表示棋盘仍可继续，随时可切回全盘。
- 383 道角部题以外墙稳固为假设。对 620 道候选题进行了额外筛选。对墙内合法首手与给定分支，用最多 42 手的局部搜索检查目标棋块被提或形成无条件活形。对劫争、无法确认的分支和可能存在其他首手的题从严处理。screening.json 记录未采用的 237 个题号与另外剔除的单独分支索引，索引从 0 起算。排除项包含结果不明确的情况。
- 每周棋题依据原谱的 Correct 标记，包括 Also correct。原谱有日本规则标记，应用仅重放本站规则下合法的局部变化，不进行跨规则的终局计分。允许多个正确着法。未标明正解的分支没有被当成反例。涉及劫争的题以到达原谱节点为止。
- 60 道实战读图题包含五类各 12 道。独立的 Python 程序重算目标棋块气点，并遍历 36 道单手题的 12,168 个空点，排除自杀后与录入点集比对。
- 收录 563 道落子题的 1,371 条正解和 1,128 条反驳。共享前缀按树重放，共 7,016 手。合法但未收录的落子可以回退或转自由试下，不判错。完成一条参考线表示达到该题标准，全盘胜负不在判定范围内。

## 复现

安装项目锁定的依赖，在 project 目录执行以下命令。日常构建不需要访问外部题库。

```sh
npm run validate:practice
npm run test:t10
npm run build:pages
```

重新导入时使用上述两个固定 Git 提交，将第一个仓库的 weekly-go-problems 目录及第二个仓库 apps/tsumego/data 下的三个 txt 文件分别放在同一输入目录的 weekly-go-problems/ 和 xt/。运行以下命令，保留本目录三个 TSV 和筛选表。

```sh
node --import tsx scripts/import-practice.ts "$INPUT_DIR"
npm run validate:practice
```

records.json 仅存棋形、分支与教学数据。每两位小写字母代表一处 SGF 坐标。编号稳定，修订号由适配器设为 1。修改题意或答案时要同步提升相应题目的修订号，避免复用旧作答。
