import type { Coord, GameState, Puzzle } from '../../core/content.generated';
import { displayCoord } from '../../core/coordinates';
import { applyPass, tryMove, type TransitionEvent } from '../../core/rules';
import { allGroups, groupAt, neighbors, pointKey } from '../../core/rules/internal';
import type { CatalogItem } from './catalog';
import { readPair } from './readPairs';
import { initialPuzzleState } from './grading';

const at = (p: Coord) => displayCoord(p, 19);
const list = (ps: Coord[]) => ps.map(at).join('、');
const belongs = (ps: Coord[], q: Coord) => ps.some(p => pointKey(p) === pointKey(q));
export const onBoard = (state: GameState) => state.moves.flatMap(m =>
  m.type === 'place' || m.type === 'pass'
    ? [(m.color === 'B' ? '黑' : '白') + (m.type === 'place' ? displayCoord(m.at, state.size) : '停一手')]
    : [],
).join(' → ');

// All observations concern the actual board after the move, never a universal
// life/death judgement. Branch membership stays exclusively in grading.ts.
function changes(event: TransitionEvent, color: 'B' | 'W') {
  const p = event.placed;
  if (!p) return '停一手，局部棋形不变。';
  const touched = event.groupsBefore?.filter(g => belongs(g.liberties, p)) ?? [];
  const own = touched.filter(g => g.color === color);
  const atari = touched.filter(g => g.color !== color && g.liberties.length === 2);
  const parts: string[] = [];
  if (own.length >= 2) parts.push('把 ' + own.map(g => at(g.stones[0])).join('、') + ' 所在的棋块接在一起');
  if (event.captured.length) parts.push('提掉 ' + list(event.captured) + ' 共 ' + event.captured.length + ' 子');
  for (const g of atari) {
    const after = groupAt(event.after, g.stones[0]);
    if (after?.isAtari) parts.push(at(g.stones[0]) + ' 一块只剩 ' + list(after.liberties) + ' 一气');
  }
  const gas = event.libertiesAfter;
  parts.push('落子所在棋块' + (gas.length === 1 ? '仅剩 ' : '有 ') + gas.length +
    ' 口气' + (gas.length <= 4 ? '（' + list(gas) + '）' : ''));
  return parts.join('，') + '。';
}

export function actualFeedback(state: GameState, failed: boolean, targetPoint?: Coord) {
  const last = state.lastMove, prev = state.undoStack.at(-1);
  if (!last || !prev || last.type !== 'place') return '';
  const target = groupAt(state.board, last.at);
  if (!target) return '';
  const captured = prev.board.flatMap((row, i) => row.flatMap((c, j) =>
    c && state.board[i][j] === null ? [{ row: i, col: j }] : []));
  const name = (last.color === 'B' ? '黑' : '白') + at(last.at);
  const details = changes({
    before: prev.board, after: state.board, captured, placed: last.at, libertiesBefore: [],
    libertiesAfter: target.liberties, groupsBefore: allGroups(prev.board),
  }, last.color);
  const chain = targetPoint && groupAt(state.board, targetPoint);
  const check = chain && !belongs(chain.stones, last.at)
    ? '再看 ' + at(targetPoint) + ' 一块，气在 ' + list(chain.liberties) + '。' : '';
  return name + ' ' + details + check + (failed ? '回到上一步，对比对手应手前后的眼形。' : '');
}

export type Frame = { state: GameState; title: string; detail: string };
export function replayLine(puzzle: Puzzle, line: string): Frame[] {
  const start = initialPuzzleState(puzzle);
  if (!start.ok || puzzle.initialPosition.size !== 19 || !line || line.length % 2) return [];
  let state = start.value;
  const frames: Frame[] = [{ state, title: '起手前', detail: '先在图上指出自己的候选点，再看对手会怎样应。' }];
  for (const pair of line.match(/../g) ?? []) {
    const p = { col: pair.charCodeAt(0) - 97, row: pair.charCodeAt(1) - 97 };
    const color = state.toPlay;
    const result = pair === '--' ? applyPass(state, color) : tryMove(state, { type: 'place', color, at: p });
    if (!result.ok) return [];
    state = result.value.nextState;
    frames.push({
      state, title: '第 ' + frames.length + ' 手 · ' + (color === 'B' ? '黑' : '白') +
        (pair === '--' ? '停一手' : at(p)), detail: changes(result.value.event, color),
    });
  }
  return frames;
}

export type Reading = {
  observe: string;
  plan: string;
  calculate: string;
  compare: string;
  transfer: string;
  next?: string;
};


// Read each marked chain / capture / connection from the same topology and
// trial engine used to play. Every supporting point and near miss is checked.
export function readBoard(item: CatalogItem): Reading | null {
  const p = item.puzzle, t = item.practice?.topic;
  const start = initialPuzzleState(p);
  if (!start.ok || !t || !p.id.startsWith('READ-')) return null;
  const { board } = start.value;
  const pair = readPair(p.id);
  if (!pair) return null;
  const { next, focus, transfer } = pair;
  const target = p.targetMarkers[0]?.points[0];
  if (target) {
    const g = groupAt(board, target);
    if (!g) return null;
    const touches = g.liberties.map(pt => ({
      pt, stones: neighbors(pt, 19).filter(q => belongs(g.stones, q)),
    }));
    const shared = touches.find(({ stones }) => stones.length > 1);
    const other = g.stones.flatMap(pt => neighbors(pt, 19)).find(q => board[q.row][q.col] === 'W');
    const trap = shared
      ? at(shared.pt) + ' 同时挨着 ' + list(shared.stones) + '。逐子相加会多算这里，空点只记一次。'
      : other ? at(other) + ' 虽紧贴目标，却已有白子。要把这个点算成气，得先让它变空。'
        : at(g.stones[0]) + ' 已有黑子，属于棋块本身，不能再当作空点。';
    return {
      observe: '从 ' + at(target) + ' 沿横竖相接的黑子走，整块共 ' + g.stones.length + ' 子（' + list(g.stones) + '）。',
      plan: focus,
      calculate: list(g.liberties) + '，去重后一共 ' + g.liberties.length + ' 口气。' +
        '可逐点反查，' + touches.map(v => at(v.pt) + ' 邻 ' + list(v.stones)).join('，') + '。',
      compare: trap,
      transfer, next,
    };
  }
  if (p.answer.type !== 'point-set') return null;
  const points = p.answer.points;
  const groups = allGroups(board);
  const targets = groups.filter(g => t === '连接' ? g.color === 'B' :
    g.color === 'W' && g.liberties.length === (t === '打吃' ? 2 : 1));
  const options = (q: Coord) => targets.filter(g => belongs(g.liberties, q));
  const goal = t === '连接' ? '分开的黑块' : t === '打吃' ? '剩两气的白块' : '只剩一气的白块';
  const explain = (q: Coord) => {
    const result = tryMove(start.value, { type: 'place', color: 'B', at: q });
    if (!result.ok) return '';
    const affected = options(q);
    if (t === '提子') return '黑 ' + at(q) + ' 提走 ' + list(result.value.event.captured) +
      ' 共 ' + result.value.event.captured.length + ' 子';
    if (t === '连接') return at(q) + ' 把 ' + affected.map(g => at(g.stones[0])).join('、') +
      ' 所在的 ' + affected.length + ' 块黑棋接在一起';
    return '黑 ' + at(q) + ' 后，' + affected.map(g => at(g.stones[0]) + ' 一块只剩 ' +
      list(groupAt(result.value.nextState.board, g.stones[0])!.liberties)).join('，');
  };
  // Choose a tempting adjacent point on this exact board, excluding the true answers.
  const near = groups.filter(g => g.color === (t === '连接' ? 'B' : 'W'))
    .flatMap(g => g.liberties).filter(q => !belongs(points, q))
    .map(q => ({ q, adjacent: groups.filter(g => belongs(g.liberties, q) &&
      g.color === (t === '连接' ? 'B' : 'W')) }))
    .sort((a, b) => b.adjacent.length - a.adjacent.length);
  let compare = '';
  for (const { q, adjacent } of near) {
    const trial = tryMove(start.value, { type: 'place', color: 'B', at: q });
    if (!trial.ok) {
      if (trial.error.code !== 'SUICIDE') continue;
      compare = '黑 ' + at(q) + ' 看似可选，但按先提子再查气的顺序，这手会自杀。';
    } else if (t === '连接') {
      if (adjacent.length !== 1) continue;
      compare = at(q) + ' 只挨着 ' + at(adjacent[0].stones[0]) + ' 所在的一块黑棋，不能接起两块。';
    } else {
      const details = adjacent.map(g => at(g.stones[0]) + ' 一块原有 ' + g.liberties.length + ' 气');
      compare = '试下黑 ' + at(q) + '。相邻白棋中，' + details.join('，') + '，' +
        (t === '提子' ? '没有一块被提掉。' : '没有一块从两气变为一气。直接提子也不等于打吃。');
    }
    break;
  }
  return {
    observe: '先找' + goal + '。图里共有 ' + targets.length + ' 块，各用一颗棋子定位在 ' +
      targets.map(g => at(g.stones[0])).join('、') + '。',
    plan: focus + (t === '连接' ? '寻找不同黑块共用的合法气点。'
      : targets.map(g => at(g.stones[0]) + ' 一块的气在 ' + list(g.liberties)).join('，') +
        '。'),
    calculate: points.map(explain).join('。') + '。',
    compare,
    transfer, next,
  };
}

// First two hints describe visible geometry only. No solution tree lookup.
export function cornerHints(puzzle: Puzzle, state: GameState): [string, string] | null {
  const target = puzzle.targetMarkers[0]?.points[0];
  if (!target || state.size !== 19 || !puzzle.id.startsWith('XT-')) return null;
  const g = groupAt(state.board, target);
  if (!g) return null;
  const liberties = g.liberties, first = liberties[0];
  const attacker = g.color === 'W';
  const owner = attacker ? '白' : '黑';
  const observe = at(target) + ' 这块' + owner + '棋有 ' + g.stones.length + ' 子、' +
    liberties.length + ' 口气。沿棋块核对 ' + list(liberties) + '。';
  const edge = liberties.filter(q => [0, 18].includes(q.row) || [0, 18].includes(q.col));
  const touches = liberties.map(pt => neighbors(pt, 19).filter(q => belongs(liberties, q)).length);
  const shared = first && liberties.length === 2 && neighbors(first, 19).some(q =>
    !state.board[q.row][q.col] && belongs(neighbors(q, 19), liberties[1]));
  let clue: string;
  if (shared) clue = '两口气之间还有能同时碰到它们的空点。若对手先占它，眼形会怎样？';
  else if (liberties.length === 3 && touches.includes(2)) {
    const straight = liberties.every(q => q.col === first.col) || liberties.every(q => q.row === first.row);
    clue = '三口气' + (straight ? '排成直线' : '拐了一个弯') + '。分别从两端和中间试想，哪种下法能把两端分开？';
  } else if (liberties.length === 2) clue = '比较这两处紧气点。对手提走棋子后，空出来的是相通的一片，还是分开的两处？';
  else if (edge.length && edge.length < liberties.length)
    clue = '其中 ' + edge.length + ' 口在边线上。先比较从边上和从里面下，哪边更怕对手先占？';
  else if (touches.includes(0)) clue = '有的气彼此不相邻。沿边逐段看，哪一段最容易被对手分开或连通？';
  else clue = '把外墙当作稳固。沿空点找拐弯和分岔处，比较先手占住与被对手抢到的区别。';
  return [observe, clue + (attacker ? '最后检查白能否借提子分眼。' : '最后检查分眼的黑子能否接应。')];
}
