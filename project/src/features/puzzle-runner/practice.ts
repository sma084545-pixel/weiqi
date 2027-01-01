import raw from '../../../content/practice/records.json';
import type { Check, Color, Coord, Puzzle, TreeNode, Viewport } from '../../core/content.generated';
import { displayCoord } from '../../core/coordinates';
import type { CatalogItem } from './catalog';
import type { PracticeRecord } from './practiceTypes';

const ggg =
  'https://github.com/gogameguru/go-problems/blob/eee12b2e39d59dbe81a8b9eaa7d4f103978d9224/weekly-go-problems/';
const xt =
  'https://github.com/omer-faruq-xteink/touch-licorice-apps/blob/126ae023ac8a700a55ed5793ef633aea8beedb43/apps/tsumego/data/';
export const credits = {
  ggg: {
    title: 'Go Game Guru · Weekly Go Problems',
    authors: 'David Ormerod、An Younggil',
    license: 'CC BY-NC-SA 4.0',
    href: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    source: 'https://github.com/gogameguru/go-problems',
    changes: '选取棋形与标注正解，编写中文题名、提示及独立读图练习',
  },
  xt: {
    title: 'XTOS · Go problems',
    authors: 'omer-faruq',
    license: 'CC BY 4.0',
    href: 'https://creativecommons.org/licenses/by/4.0/',
    source: 'https://github.com/omer-faruq-xteink/touch-licorice-apps/tree/main/apps/tsumego',
    changes: '转换角部题、解答和反驳，补充中文提示与目标标记',
  },
};
export function origin(id: string) {
  const [series, key] = id.split('-'),
    n = Number(key.slice(1));
  const isXt = series === 'XT';
  const level = isXt
    ? ({ B: 'beginner', I: 'intermediate', A: 'advanced' } as Record<string, string>)[key[0]]
    : ({ E: 'easy', I: 'intermediate', H: 'hard' } as Record<string, string>)[key[0]];
  const url = isXt
    ? xt + level + '.txt#L' + n
    : ggg + level + '/ggg-' + level + '-' + String(n).padStart(2, '0') + '.sgf';
  return { ...(isXt ? credits.xt : credits.ggg), url };
}
const basics = { schemaVersion: 1, rulesetId: 'GO-CLUB-AREA-1', revision: 1 } as const;
const checked = (method: string, evidence: string): Check => ({
  status: 'passed',
  checkedAt: '2026-12-28',
  method,
  evidence: [evidence],
});
const decode = (pair: string): Coord => ({ col: pair.charCodeAt(0) - 97, row: pair.charCodeAt(1) - 97 });
const pairs = (s: string) => s.match(/../g) ?? [];
export function lineText(line: string) {
  return pairs(line)
    .map((p, i) => (i % 2 ? '白' : '黑') + (p === '--' ? '停一手' : displayCoord(decode(p), 19)))
    .join(' → ');
}
const questions: Record<string, string> = {
  做活: '怎样为黑棋找到活路？',
  杀棋: '怎样破坏白棋的眼形，阻止它净活？',
  劫争: '怎样利用局部劫争争取最好的结果？',
  对杀: '双方短兵相接，怎样安排收气和延气的次序？',
  手筋: '找出局部最有效的着法，算清白的应手。',
  逃子: '怎样帮受困的黑子突围？',
  连接: '怎样让分开的黑棋取得联系？',
  切断: '怎样阻止两边白棋接应？',
  吃子: '怎样捉住局部的白棋？',
  官子: '怎样在局部争取更好的收束？',
};
const drills: Record<string, [string, string, string]> = {
  数气: [
    '数出三角标记所在整块黑棋的气。',
    '沿着横竖方向找出连成一块的黑子。',
    '同一个空点挨着两颗黑子也只算一次。',
  ],
  找气: [
    '选出三角标记所在整块黑棋的所有气。',
    '沿着整块黑棋走一圈，别漏掉内部的空点。',
    '只选紧邻这一块的空点，不计斜邻和其他黑块独有的气。',
  ],
  提子: [
    '选出黑方一手能提掉至少一颗白子的所有落点。',
    '先找只剩一口气的白棋。',
    '提子后再检查黑棋的气，多块白棋可能共用最后一口气。',
  ],
  连接: [
    '选出黑方一手能直接连起至少两块黑棋的所有落点。',
    '先分清哪些黑棋原本就已经相连。',
    '只考虑与不同黑块横竖相邻的合法落点，斜邻不算。',
  ],
  打吃: [
    '选出黑方一手能把任一白块从两气压到一气的所有落点。',
    '先数清哪些白块恰有两气。',
    '两口气分别尝试，排除黑棋自杀的落点。直接提掉一块本身不算打吃。',
  ],
};
function makeAnswer(r: PracticeRecord): Pick<Puzzle, 'answer' | 'coveredBranches'> {
  if (r.points) {
    const points = pairs(r.points).map(decode),
      explanation =
        drills[r.topic][2] +
        ' 对应的 ' +
        points.length +
        ' 个点为 ' +
        points.map((p) => displayCoord(p, 19)).join('、') +
        '。';
    return {
      answer:
        r.topic === '数气'
          ? { type: 'number', value: points.length, explanation }
          : { type: 'point-set', points, explanation },
      coveredBranches: [],
    };
  }
  const nodes: TreeNode[] = [],
    byPrefix = new Map<string, TreeNode>(),
    coveredBranches: string[][] = [];
  function add(prefix: string, move: TreeNode['move']) {
    const node: TreeNode = {
      nodeId: 'p' + nodes.length,
      move,
      children: [],
      outcome: 'continue',
      terminalStatus: null,
      evidence: [],
      explanation: '',
    };
    byPrefix.set(prefix, node);
    nodes.push(node);
    return node;
  }
  const root = add('', null);
  function branch(line: string, fail: boolean) {
    let parent = root,
      prefix = '';
    const path = [root.nodeId];
    for (const [i, pair] of pairs(line).entries()) {
      const color: Color = i % 2 ? 'W' : 'B';
      prefix += pair;
      let next = byPrefix.get(prefix);
      if (!next) {
        next = add(
          prefix,
          pair === '--' ? { type: 'pass', color } : { type: 'place', at: decode(pair), color },
        );
        parent.children.push(next.nodeId);
      }
      if (fail || prefix === line) {
        next.outcome = fail ? 'failure' : 'success';
        next.evidence = [r.id + (fail ? ' · WRONG' : ' · ' + (r.id.startsWith('XT') ? 'RIGHT' : 'Correct'))];
        next.explanation = fail
          ? '白方按原谱应对后，黑棋未达成目标。重试时先考虑白方刚才的落点。'
          : (r.hint ?? '') + ' 本线与原谱正解相符。';
      }
      path.push(next.nodeId);
      parent = next;
    }
    coveredBranches.push(path);
  }
  r.lines!.forEach((line) => branch(line, false));
  r.wrong?.forEach((line) => branch(line, true));
  return {
    answer: {
      type: 'move-tree',
      rootNodeId: root.nodeId,
      nodes,
      uncoveredPolicy: 'unknown',
      uniquenessClaim: false,
      uniquenessEvidence: [],
    },
    coveredBranches,
  };
}
function windowFor(r: PracticeRecord): Viewport {
  const points = pairs(
    r.black + r.white + (r.points ?? '') + (r.lines ?? []).join('') + (r.wrong ?? []).join(''),
  )
    .filter((p) => p !== '--')
    .map(decode);
  const rows = points.map((p) => p.row),
    cols = points.map((p) => p.col);
  const size = Math.min(
    19,
    Math.max(7, Math.max(...rows) - Math.min(...rows) + 3, Math.max(...cols) - Math.min(...cols) + 3),
  );
  const start = (a: number[]) =>
    Math.max(0, Math.min(19 - size, Math.floor((Math.min(...a) + Math.max(...a) - size + 1) / 2)));
  const rowStart = start(rows),
    colStart = start(cols);
  return { rowStart, colStart, rowEnd: rowStart + size - 1, colEnd: colStart + size - 1 };
}
const levels: Record<string, number> = { 'XT-B': 1, 'XT-I': 2, 'XT-A': 3, 'GGG-E': 3, 'GGG-I': 4, 'GGG-H': 5 };
export function practiceItem(r: PracticeRecord): CatalogItem {
  const { topic, id } = r,
    source = origin(id),
    isCorner = id.startsWith('XT'),
    drill = id.startsWith('READ');
  const level = drill ? (topic === '数气' || topic === '找气' ? 1 : 2) : levels[id.slice(0, -3)];
  const category = ['数气', '找气'].includes(topic)
    ? 'LIB'
    : ['提子', '打吃', '吃子', '手筋', '对杀'].includes(topic)
      ? 'CAP'
      : ['连接', '切断', '逃子'].includes(topic)
        ? 'CON'
        : topic === '官子'
          ? 'AREA'
          : 'LIFE';
  const color = isCorner && topic === '杀棋' ? 'W' : 'B';
  const label =
    (color === 'W' ? '白' : '黑') +
    '棋' +
    (r.target ? ' ' + displayCoord(decode(r.target), 19) + ' 所在棋块' : '');
  const prompt = drill
    ? drills[topic][0]
    : '黑先。' +
      (isCorner
        ? topic === '做活'
          ? '救活三角标记所在的黑棋。'
          : '阻止三角标记所在的白棋做活。'
        : questions[topic]);
  const hint = drill
    ? drills[topic].slice(1)
    : [
        r.hint!,
        isCorner
          ? '先把包围外墙视为稳固，比较点入和缩小眼位的差别。'
          : '先在心里交换黑白，找出白最不愿意让黑占到的点，再检查白方的反击。',
      ];
  const reveal = r.lines
    ? '参考变化　' + lineText(r.lines[0])
    : '核对点位　' +
      pairs(r.points!)
        .map((p) => displayCoord(decode(p), 19))
        .join('、');
  const stones = (s: string, color: Color) => pairs(s).map((p) => ({ ...decode(p), color }));
  const puzzle: Puzzle = {
    ...basics,
    id,
    kind: 'Puzzle',
    developmentOnly: false,
    category,
    difficulty: {
      level: level === 1 ? 'beginner' : level <= 3 ? 'elementary' : 'optional-challenge',
      rationale: drill ? '按识别棋块与单手判断分级。' : '按原题集分级，主线手数供参考。',
    },
    initialPosition: {
      ...basics,
      id: 'POS-' + id,
      kind: 'Position',
      size: 19,
      toPlay: 'B',
      historyPolicy: 'fresh-setup',
      history: null,
      stones: [...stones(r.black, 'B'), ...stones(r.white, 'W')],
    },
    prompt,
    firstPlayer: 'B',
    targetMarkers: r.target
      ? [{ type: 'target', markerId: 'anchor', points: [decode(r.target)], label, owner: color }]
      : [],
    conditions: {
      boundary: 'full-board',
      viewport: windowFor(r),
      external: '在完整十九路盘上按本站规则落子，向外延伸的线表示棋盘未结束。以当前摆子为起点。',
      assumptions: drill
        ? ['只判断题干指定的局部性质，不评价整盘优劣。']
        : [
            isCorner
              ? '按原题假设，包围一方的外墙稳固，只考虑角部。'
              : '只跟随原谱标明的正确变化。涉及劫争时，不推断盘外劫材或最终胜负。',
            '未收录的合法着法不判错。',
          ],
    },
    hints: [...hint, reveal],
    ...makeAnswer(r),
    sources: [
      {
        type: 'adapted',
        title: source.title,
        url: source.url,
        accessedAt: '2026-12-28',
        note: source.authors + ' · ' + source.changes + ' · ' + source.license + ' ' + source.href,
      },
    ],
    validation: {
      structure: checked('schema v1', id),
      moveLegality: checked('GO-CLUB-AREA-1', id),
      solutionChecked: checked(
        drill ? '局部棋块及合法候选点核对' : '核对原谱标注与可重放分支，未穷举全部变化',
        id,
      ),
      externalReferenceChecked: checked('源文件及许可', id),
      modelChecked: null,
      humanReviewed: null,
    },
    relatedContent: [],
  };
  return {
    puzzle,
    title: r.title,
    pedagogy: null,
    status: 'available',
    message: '可作答',
    practice: {
      level,
      topic,
      tags: r.tags,
      lines: r.lines ?? [],
      wrong: r.wrong ?? [],
      source: drill ? '实战读图' : isCorner ? '角部死活' : '每周棋题',
    },
  };
}
let cached: CatalogItem[] | undefined;
export function practiceCatalog() {
  return (cached ??= (raw as PracticeRecord[]).map(practiceItem));
}
