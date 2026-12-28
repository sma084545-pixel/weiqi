// Offline, deterministic importer. Source revisions and file layout in content/practice/README.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { previewSgf } from '../src/features/file-exchange/sgf';
import type { SgfNode } from '../src/features/file-exchange/types';
import type { Color, Coord, Position } from '../src/core/content.generated';
import { getGroup, getLiberties, startGame, tryMove, type Result } from '../src/core/rules';
import { boardFromPosition, displayCoord } from '../src/core/coordinates';
import type { PracticeRecord } from '../src/features/puzzle-runner/practiceTypes';

const root = process.argv[2];
assert(root, 'Supply the directory containing weekly-go-problems/ and xt/');
const read = (path: string) => readFileSync(path, 'utf8').trim();
const xy = ({ col, row }: Coord) => String.fromCharCode(col + 97, row + 97);
const label = (at: Coord) => displayCoord(at, 19);
const unwrap = <T>(r: Result<T>) => {
  if (!r.ok) throw Error(r.error.code);
  return r.value;
};
const screen: { exclude: string[]; dropLines: Record<string, number[]>; dropWrong: Record<string, number[]> } =
  JSON.parse(read('content/practice/screening.json'));
const issues: string[] = [];
const records: PracticeRecord[] = [];
const seen = new Set<string>();
function signature(p: Position) {
  const transforms = [];
  for (let n = 0; n < 8; ++n) {
    transforms.push(
      p.stones
        .map(({ row, col, color }) => {
          const x = n & 1 ? 18 - col : col,
            y = n & 2 ? 18 - row : row;
          return color + xy(n & 4 ? { col: y, row: x } : { col: x, row: y });
        })
        .sort()
        .join(''),
    );
  }
  return transforms.sort()[0];
}
function groups(p: Position, color: Color) {
  const board = boardFromPosition(p),
    visited = new Set<string>();
  return p.stones
    .filter((s) => s.color === color)
    .flatMap((s) => {
      if (visited.has(xy(s))) return [];
      const group = unwrap(getGroup(board, s))!;
      for (const at of group.stones) visited.add(xy(at));
      return [{ stones: group.stones, libs: unwrap(getLiberties(board, s)) }];
    })
    .sort((a, b) => b.stones.length - a.stones.length);
}
function parse(raw: string, id: string) {
  const data = previewSgf(raw, id + '.sgf');
  if (
    !data.ok ||
    !data.position ||
    data.size !== 19 ||
    data.position.toPlay !== 'B' ||
    data.games.length !== 1
  ) {
    issues.push(id + ' ' + data.issues.map((x) => x.code).join());
    return;
  }
  const p = data.position,
    sign = signature(p);
  if (seen.has(sign)) {
    issues.push(id + ' symmetry duplicate');
    return;
  }
  const pieces = (color: Color) =>
    p.stones
      .filter((s) => s.color === color)
      .map(xy)
      .join('');
  return { p, sign, tree: data.games[0].root, base: { id, black: pieces('B'), white: pieces('W') } };
}
function moves(tree: SgfNode) {
  const lines: string[] = [],
    wrong: string[] = [];
  function visit(node: SgfNode, path: string) {
    if (node.move) {
      assert.equal(node.move.color, path.length % 4 === 0 ? 'B' : 'W');
      path += node.move.at ? xy(node.move.at) : '--';
    }
    if (/^(?:RIGHT\b|(?:(?:this is )?also )?correct\b)/i.test(node.comment.trim())) {
      lines.push(path);
      return;
    }
    if (node.comment === 'WRONG' && node.children.length === 1 && path.length === 2) {
      const reply = node.children[0].move;
      assert(reply?.color === 'W');
      wrong.push(path + (reply.at ? xy(reply.at) : '--'));
      return;
    }
    node.children.forEach((child) => visit(child, path));
  }
  visit(tree, '');
  return { lines: [...new Set(lines)], wrong };
}
const ggg = (level: string, n: number) =>
  read(root + '/weekly-go-problems/' + level + '/ggg-' + level + '-' + String(n).padStart(2, '0') + '.sgf');
const pad = (n: number) => String(n).padStart(3, '0');
for (const [i, level] of ['easy', 'intermediate', 'hard'].entries()) {
  for (const row of read('content/practice/' + level + '.tsv').split('\n')) {
    const [num, topic, title, tags, hint] = row.split('\t');
    assert(hint && topic && title && tags);
    const id = 'GGG-' + 'EIH'[i] + pad(+num),
      data = parse(ggg(level, +num), id);
    if (!data) continue;
    const { base, sign, tree } = data,
      { lines } = moves(tree);
    if (!lines.length) {
      issues.push(id + ' no explicit Correct');
      continue;
    }
    seen.add(sign);
    records.push({ ...base, topic, title, tags: tags.split(/[,，]/), hint, lines });
  }
}
for (const [i, level] of ['beginner', 'intermediate', 'advanced'].entries()) {
  for (const [index, raw] of read(root + '/xt/' + level + '.txt')
    .split('\n')
    .entries()) {
    const id = 'XT-' + 'BIA'[i] + pad(index + 1),
      data = parse(raw, id);
    if (!data) continue;
    if (screen.exclude.includes(id)) continue;
    const { base, sign, p, tree } = data,
      original = moves(tree);
    const lines = original.lines.filter((_, k) => !screen.dropLines[id]?.includes(k));
    const wrong = original.wrong.filter((_, k) => !screen.dropWrong[id]?.includes(k));
    assert(lines.length);
    assert(/^Black to (kill|live)$/.test(tree.comment));
    const live = tree.comment.endsWith('live'),
      target = groups(p, live ? 'B' : 'W')[0];
    const anchor = target.stones[0];
    const corner = (anchor.row < 9 ? '上' : '下') + (anchor.col < 9 ? '左' : '右');
    const region = corner[1] + corner[0] + '角';
    const topic = live ? '做活' : '杀棋';
    seen.add(sign);
    records.push({
      ...base,
      topic,
      title: region + ' · ' + (live ? '救黑' : '攻白') + ' ' + target.stones.length + ' 子',
      tags: [region, '角部', live ? '做眼' : '破眼'],
      target: xy(anchor),
      lines,
      wrong,
      hint:
        '先沿三角标出的' +
        (live ? '黑' : '白') +
        '棋数一圈，共有 ' +
        target.libs.length +
        ' 口气。' +
        (live
          ? '留意能把眼位分开的点，先想白方会从哪里破坏。'
          : '比较从内点入与从外收气，哪种能阻止白棋分出两眼？'),
    });
  }
}
// Turn different diagrams into exact one-move drills. The answer is not the SGF's tactical main line.
const quota: Record<string, number> = { 数气: 12, 找气: 12, 提子: 12, 打吃: 12, 连接: 12 };
for (let n = 65; n <= 140 && Object.values(quota).some(Boolean); n++) {
  for (const [i, level] of ['easy', 'intermediate', 'hard'].entries()) {
    const id = 'READ-' + 'EIH'[i] + pad(n),
      data = parse(ggg(level, n), id);
    if (!data) continue;
    const { base, p, sign } = data;
    const black = groups(p, 'B'),
      white = groups(p, 'W');
    const game = unwrap(startGame(p, { gameId: id, mode: 'full-game', komi: 0 }));
    const picks: Record<string, Coord[]> = { 提子: [], 打吃: [], 连接: [] };
    const candidates = new Map([...black, ...white].flatMap((g) => g.libs).map((at) => [xy(at), at]));
    for (const [point, at] of candidates) {
      const r = tryMove(game, { type: 'place', at, color: 'B' });
      if (!r.ok) continue;
      if (r.value.event.captured.length) picks['提子'].push(at);
      if (white.some((g) => g.libs.length === 2 && g.libs.some((l) => xy(l) === point))) picks['打吃'].push(at);
      if (black.filter((g) => g.libs.some((l) => xy(l) === point)).length >= 2) picks['连接'].push(at);
    }
    const topic = ['提子', '连接', '打吃'].find(
      (t) => quota[t] && picks[t].length >= 1 && picks[t].length <= 4,
    );
    if (topic) {
      records.push({
        ...base,
        topic,
        title: (
          { 提子: '哪些白棋只剩一气', 打吃: '找出所有打吃点', 连接: '一手连起几块黑棋' } as Record<
            string,
            string
          >
        )[topic],
        tags: ['实战读图', topic],
        points: picks[topic].map(xy).join(''),
      });
      seen.add(sign);
      quota[topic]--;
      continue;
    }
    const type = quota['数气'] >= quota['找气'] ? '数气' : '找气';
    const g = black.find((x) => x.stones.length >= 3 && x.libs.length >= 3 && x.libs.length <= 9);
    if (!quota[type] || !g) continue;
    records.push({
      ...base,
      topic: type,
      title: label(g.stones[0]) + ' 黑棋的' + (type === '数气' ? '气数' : '全部气点'),
      tags: ['实战读图', '气', '棋块'],
      target: xy(g.stones[0]),
      points: g.libs.map(xy).join(''),
    });
    seen.add(sign);
    quota[type]--;
  }
}
console.log({ issues, quota, count: records.length });
assert.deepEqual(issues, []);
assert.equal(records.length, 623);
assert.equal(new Set(records.map((r) => r.id)).size, records.length);
writeFileSync(
  'content/practice/records.json',
  '[\n' + records.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n',
);
