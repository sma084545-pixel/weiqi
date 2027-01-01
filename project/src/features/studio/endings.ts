import type { Color, GameState, Size } from '../../core/content.generated';
import { area, nameOf, start, step } from './rules';
import { displayCoord } from '../../core/coordinates';

export const chapters = [
  '最后的单官',
  '封住边空',
  '救棋还是收空',
  '两处官子比大小',
  '先手与脱先',
  '判断盘面与贴目',
];
export const chapterIntro = [
  '单官（dame）是双方都没有围住的交界点。按本社面积规则，安全占住一点多一颗活子，填自己的空却只是把一空换成一子。',
  '一线是棋盘边界。先看通道被谁封住，再从空点沿横竖连走到尽头。只邻己方棋子的整片空才是自己的围空。',
  '先查最后一气。救下一颗的价值要同时考虑对方若提掉它，原地会归谁。提子账本不额外加分。',
  '分别推演我先走这里、对手先走这里。两条线的分差之差叫出入；它不同于某一方单独增加的分数。',
  '先手（sente）取决于对方是否值得应。试算脱先占别处的收益，再考虑允许对手接着走的代价。不能把对方的配合当成强制。',
  '先合计盘上活子与围空，分清中立点，最后把开局约定的贴目（komi）加给白方。紧凑局面可用盘上交点总数反查。',
];
const questions = [
  ['最后一口空隙', '黑白两侧都活了，中间一点还会改变结果吗？'],
  ['边线上的单官', '交点靠着边线，同时邻黑白两方。谁能把它变成自己的面积？'],
  ['第三只眼要填吗', '自己有三块围空。填进去的一子增加了多少净面积？'],
  ['慢一手的价格', '你若先停手，对方还有机会抢单官吗？先核对现在轮到谁。'],
  ['最后三点', '交界还剩三个空点。按给定顺序轮流填，谁能多占一个？'],
  ['两点平分', '只剩偶数个单官。如果换对方先拿，最后每人会占几个？'],
  ['四处交界', '数完双方各能占的点，再判断填自己一空有没有损失。'],
  ['奇数与先下', '五处交界轮流落子。把第一手换成停手，谁多得一点？'],
  ['贴目与单官', '贴目可能改变赢家，却会不会改变抢占一个中立点的收益？'],
  ['从边到中腹', '别只数棋盘中央。边缘同样可能留有双方都能走的点。'],
];
const discussion = [
  ['为什么不先填眼？', '在本题已经安全的围空里加子，活子和围空一增一减。只有占交界点才能凭空多出面积。'],
  ['谁的墙完整？', '用手指从最边上的空点向内走。落子把通向异色棋的路截断以后，整段空就有了归属。'],
  ['多算下一手', '若对手先封住唯一出口，被提的棋子和它们留下的空都会影响差距。不要给提子再记一遍分。'],
  [
    '把两个结果相减',
    '一个被提的位置从原来一方的活子转为另一方的空，分差改变两点。两边都能抢的落点也要分别计入。',
  ],
  [
    '检验这手是否真是先手',
    '只要对手有更大的地方，就可能不应。先把对方的两条路都走到同一比较终点，再谈先后手。',
  ],
  ['反算一次', '黑面积与白面积（不含贴目）加上中立点，正好等于棋盘交点总数。再把贴目只加给白方一次。'],
];
export const endingIds = Array.from({ length: 60 }, (_, i) => 'YOS-' + String(i + 1).padStart(3, '0'));
export function makeEnding(index: number) {
  const part = Math.floor(index / 10),
    j = index % 10,
    id = endingIds[index];
  if (!id) throw Error('无此官子练习');
  const size: Size = index === 0 ? 5 : 9;
  const mid = (size - 1) / 2;
  const actor: Color = j % 3 === 1 || j === 8 ? 'W' : 'B';
  const foe: Color = actor === 'B' ? 'W' : 'B',
    side = actor === 'B' ? 1 : -1;
  const rows: string[][] = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) =>
      r < mid ? 'B' : r > mid ? 'W' : (c + j + part) % 4 < 2 ? 'B' : 'W',
    ),
  );
  const set = (r: number, c: number, x: string) => {
    rows[r][c] = x;
  };
  const name = (c: number, r = mid) => displayCoord({ col: c, row: r }, size);
  const voids = size === 5 ? [1, 3] : [1, 4, 7];
  for (const c of voids) {
    set(0, c, '.');
    set(size - 1, c, '.');
  }
  const inside = name(4, actor === 'B' ? 0 : 8);
  const hole = (c: number) => {
    set(mid, c, '.');
    return name(c);
  };
  // An isolated column with one outlet. The far end and both sides have a solid opposing wall.
  const finger = (c: number, length: number, who: Color) => {
    const sign = who === 'B' ? 1 : -1;
    for (let k = 1; k <= length; k++) set(mid + k * sign, c, who);
    set(mid, c === 8 ? 7 : c + 1, who === 'B' ? 'W' : 'B');
    return hole(c);
  };
  let title = '',
    ask = '',
    hint = '',
    paths: string[][] = [];
  let komi = [0, 0, 0, 0.5, 0, 0, 1.5, 0, 2.5, 0][j];
  if (part === 0) {
    [title, hint] = questions[j];
    const points = [
      [2],
      [8],
      [5],
      [3],
      [0, 4, 7],
      [1, 6],
      [1, 2, 5, 8],
      [0, 1, 4, 6, 7],
      [3, 7, 8],
      [0, 2, 3, 7, 8],
    ][j].map((c) => hole(c));
    if (size === 5) rows[mid] = ['B', 'B', '.', 'W', 'W'];
    paths = [points, ['pass', ...points]];
    if (size > 5) paths.push([inside, ...points]);
    if (points.length === 1) paths.push(['pass', 'pass']);
    ask = '比较以下收束方式，哪条线让' + nameOf(actor) + '方的最终分差最有利？';
  } else if (part === 1) {
    const right = j % 2 === 1,
      dir = right ? -1 : 1,
      edge = right ? 8 : 0;
    const width = [1, 2, 3, 1, 2, 3, 2, 1, 3, 2][j],
      gate = edge + dir * (width + 1);
    for (let k = 0; k <= width; k++) {
      set(mid, edge + dir * k, k === 0 ? actor : '.');
      set(mid + side, edge + dir * k, actor);
    }
    hole(gate);
    set(mid, gate + dir, foe);
    const spare = j % 3 === 0 ? inside : hole(right ? 1 : 7);
    title = [
      '一线封口',
      '看清整片空',
      '边线有多长',
      '贴目下的缺口',
      '先封还是先占',
      '三点相连',
      '封口也算一子',
      '最外侧的诱惑',
      '窄门宽腹',
      '围空与实子',
    ][j];
    ask = '本题只比较两条约定收束线。' + nameOf(actor) + '方先封边好，还是先走另一处好？也可能等价。';
    hint = '从 ' + name(edge + dir) + ' 开始看。' + name(gate) + ' 被对方占住时，这片空还只接触一种颜色吗？';
    // After intrusion the perimeter is mixed. Fill alternating from the inner end to make both results countable.
    const rest = [name(gate - dir)];
    paths = [
      [name(gate), spare === inside ? 'pass' : spare],
      [spare, name(gate), ...rest],
    ];
  } else if (part === 2) {
    const c = [0, 2, 4, 7, 1, 8, 5, 3, 6, 2][j],
      len = [1, 2, 1, 2, 2, 1, 2, 1, 1, 2][j];
    const own = j % 4 !== 2;
    const a = finger(c, len, own ? actor : foe),
      s = hole((c + 4) % 9);
    title = name(c, mid + (own ? side : -side)) + ' 的' + ['', '一子', '两子'][len] + '能否决定先后？';
    ask = '若另一方立刻占余下的一点，哪条线对' + nameOf(actor) + '方更好？';
    hint = '找到伸入对方地盘的棋块，从末端沿原路逐点数气。哪一手既占交界又改变棋块的归属？';
    paths = [
      [a, s],
      [s, a],
    ];
  } else if (part === 3) {
    const left = [0, 1, 2, 3, 0, 2, 1, 3, 2, 1][j],
      right = [7, 6, 8, 7, 5, 6, 8, 8, 5, 7][j];
    const x = j % 2 === 0 ? 2 : 1,
      y = 3 - x;
    const a = finger(left, x, j % 3 === 0 ? actor : foe),
      b = finger(right, y, j % 3 === 2 ? actor : foe);
    title = [
      '救两子还是提一子',
      '提一还是提二',
      '两处打吃',
      '小块与大块',
      '两处都能提',
      '提一还是救二',
      '盘边的取舍',
      '中腹一子与边上两子',
      '少算一颗',
      '数清两条尾巴',
    ][j];
    ask = '两处都只剩一口气。对方占另一处时，哪种交换让' + nameOf(actor) + '方的分差较好？';
    hint = '先圈出各自连接的整块。别急着看提子动画，分别标出交换之后属于双方的点。';
    paths = [
      [a, b],
      [b, a],
    ];
  } else if (part === 4) {
    const c = [1, 2, 3, 6, 7, 2, 2, 4, 5, 1][j],
      spare = c < 4 ? 7 : 1;
    const width = [2, 2, 3, 2, 2, 2, 2, 2, 2, 3][j];
    const gates = [c, c + width - 1];
    for (let k = 0; k < width; k++) {
      set(mid + side, c + k, actor);
      set(mid, c + k, foe);
    }
    if (c > 0) set(mid, c - 1, foe);

    const a = hole(gates[0]),
      b = hole(gates[1]);
    // Now the opponent has already given atari at the first gate.
    set(mid, gates[0], foe);
    const other = [0, 3, 1, 0, 3, 2, 0, 2, 1, 2][j];
    if (other === 3) set(mid - side * 2, spare === 7 ? 6 : 2, foe);
    const s = other ? finger(spare, Math.min(other, 2), foe) : hole(spare);
    title = [
      '能否置之不理',
      '先救还是先提',
      '三子在外',
      '应手的价值',
      '看清打吃',
      '两边各有两子',
      '守住边线',
      '同样大的两处',
      '反击的成本',
      '谁能拿到下一手',
    ][j];
    ask =
      '对方刚在 ' +
      a +
      ' 打吃。选择应住或脱先，对方再走剩下的一处。' +
      nameOf(actor) +
      '方更愿意接受哪个结果？';
    hint = '从 ' + name(c, mid + side) + ' 沿横线找同色棋，算清不应时会被提几颗。再看另一处具体能拿到什么。';
    paths = [
      [b, s],
      [s, b],
    ];
  } else {
    const pts = [
      [0, 2, 4],
      [1, 2, 5, 8],
      [3],
      [0, 7],
      [2, 4, 5],
      [0, 3, 6, 7, 8],
      [4, 6, 7],
      [2],
      [1, 5],
      [0, 1, 2, 6],
    ][j].map((c) => hole(c));
    for (const col of [0, 8, 3, 5].slice(0, 1 + (j % 4))) set(j % 2 ? 0 : 8, col, '.');
    title = [
      '三处中立',
      '贴半点',
      '盘面领先够吗',
      '先数白方',
      '盘边的空',
      '五处未收',
      '数子与数空',
      '一次性贴目',
      '反查总数',
      '领先几何',
    ][j];
    komi = [0, 0.5, 1.5, 2.5, 0, 1, 0.5, 3.5, 0, 1.5][j];
    ask = '按图中顺序收完，黑方总分减去白方总分是多少？白方领先时填负数。';
    hint = '先将黑白各自的子与空一起算。也可先数一方，用 81 减去其面积和中立点得到另一方的面积，再处理贴目。';
    paths = [pts];
  }
  if ((j * 7 + part * 3) % 5 < 3) paths.reverse();
  if (j % 3 === 1 && paths.length > 2) paths.push(paths.shift()!);
  const g = start(
    id,
    size,
    rows.map((r) => r.join('')),
    actor,
    komi,
  );
  const lines = paths.map((path) => {
    let game = g;
    const frames = [g],
      taken: number[] = [];
    for (const label of path) {
      const t = step(game, label);
      game = t.nextState;
      frames.push(game);
      taken.push(t.event.captured.length);
    }
    const score = area(game);
    return { path, frames, taken, score };
  });
  const best = (actor === 'B' ? Math.max : Math.min)(...lines.map((l) => l.score.difference));
  const solved = lines.flatMap((line, i) => (line.score.difference === best ? [i] : []));
  return { part, id, index, title, ask, hint, lines, solved, actor, g, follow: discussion[part] };
}
export function notation(g: GameState, move: string) {
  return nameOf(g.toPlay) + (move === 'pass' ? '停手' : ' ' + move);
}

// Compare ownership, not the number of stones removed. A replaced stone and
// territory of the same colour contribute equally under GO-CLUB-AREA-1.
type Ending = ReturnType<typeof makeEnding>;
function ownership(line: Ending['lines'][number]) {
  const last = line.frames[line.frames.length - 1];
  const values = last.board.map((row) => row.map((s) => (s === 'B' ? 1 : s === 'W' ? -1 : 0)) as number[]);
  for (const at of line.score.blackTerritory) values[at.row][at.col] = 1;
  for (const at of line.score.whiteTerritory) values[at.row][at.col] = -1;
  return values;
}
export function explainEnding(q: Ending, branch: number) {
  const line = q.lines[branch],
    s = line.score;
  const actor = q.actor === 'B' ? 1 : -1;
  const pre = s.blackTotal - (s.whiteTotal - s.komi);
  if (q.part === 5)
    return {
      change: 0,
      account:
        '不计贴目时，黑减白为 ' +
        pre +
        ' 点。白方再加 ' +
        s.komi +
        ' 点，所以黑减白为 ' +
        s.difference +
        ' 点。',
      transfer: '若白方多贴半点，黑减白会变成多少？',
      answer: '黑减白减少半点，变为 ' + (s.difference - 0.5) + ' 点。盘上的子、空与中立点都没有变。',
    };
  const compare = q.solved.includes(branch)
    ? q.lines.findIndex((_, i) => !q.solved.includes(i))
    : q.solved[0];
  const other = compare < 0 ? (branch + 1) % q.lines.length : compare;
  const from = ownership(q.lines[other]),
    to = ownership(line);
  const groups = new Map<string, string[]>();
  let change = 0;
  const side = (n: number) => (n === 0 ? '中立' : n === 1 ? '黑' : '白');
  for (const [row, cols] of to.entries())
    for (const [col, end] of cols.entries()) {
      const before = from[row][col];
      if (before === end) continue;
      const d = (end - before) * actor;
      change += d;
      const key =
        side(before) + '转为' + side(end) + '，每点' + (d > 0 ? '增加' : '减少') + Math.abs(d) + ' 点';
      groups.set(key, [...(groups.get(key) ?? []), displayCoord({ row, col }, q.g.size)]);
    }
  const explain = [...groups.entries()]
    .map(([rule, points]) => points.join('、') + ' 从' + rule + '。')
    .join('');
  const account =
    '从 ' +
    'ABCD'[other] +
    ' 线换到 ' +
    'ABCD'[branch] +
    ' 线，按' +
    nameOf(q.actor) +
    '方的分差计算。' +
    (explain || '落子次序变了，每个交点的归属都相同。') +
    (change === 0 ? '净变化为零。' : '合计' + (change > 0 ? '增加' : '减少') + Math.abs(change) + ' 点。');
  const [transfer, answer] = [
    [
      '把同一颗棋从安全的自家空移到一个可安全占住的单官，面积怎么算？',
      '自家少一子、恢复一空，合计不变。单官由中立变成己方一子，净增一点。',
    ],
    [
      '从边上的空点沿横竖走，碰到双方的墙，这片空怎么记？',
      '在双方都活、无额外约定时，这片空记为中立。走到边线本身不决定颜色。',
    ],
    [
      '如果只看提子数，还漏掉了什么？',
      '提掉的棋子会从盘面消失，留下的位置还要按连通的空区重新归属。不能再把提过的棋子加一次。',
    ],
    [
      '只改白方贴目，两处的优先级会交换吗？',
      '在同一规则下，两条线的黑减白都扣去同样的贴目。分差之差保持不变。',
    ],
    [
      '如果对方脱先还可以得到别处的收益，要多大才会改变选择？',
      '两线相差 ' + Math.abs(change) + ' 点。以分差计，较差的一线在别处多得同样多时追平，再多才会反超。',
    ],
  ][q.part];
  return { other, account, change, transfer, answer };
}
