import records from '../../../content/studio/scores.json';
import { lessons } from './commentaries';
import { start, step, localResult, nameOf } from './rules';
import { displayCoord } from '../../core/coordinates';
import type { Size, GameState } from '../../core/rules';
export const library = records.map((r, i) => ({ ...r, ...lessons[i], size: r.size as Size }));
export function replay(index: number) {
  const { id, size, moves } = library[index];
  return moves.reduce((g, m) => step(g, m).nextState, start(id, size));
}
export function describe(g: GameState, n: number) {
  const move = g.moves[n - 1];
  if (!move) return '空盘，黑先。';
  const color = 'color' in move ? nameOf(move.color) : '';
  if (move.type !== 'place')
    return (
      color +
      (move.type === 'pass'
        ? '停一手。'
        : move.type === 'resign'
          ? '认输。'
          : move.type === 'resume'
            ? '恢复对局。'
            : '确认计分。')
    );
  const after = g.undoStack[n] ?? g;
  const { count, libs } = localResult(after.board, move.at, g.size);
  const num = after.captures[move.color] - g.undoStack[n - 1].captures[move.color];
  return (
    color +
    ' ' +
    displayCoord(move.at, g.size) +
    (num ? ' 提 ' + num + ' 子' : '') +
    '。落子后这一块有 ' +
    count +
    ' 子、' +
    libs.length +
    ' 气。' +
    (libs.length <= 3 ? '气在 ' + libs.join('、') + '。' : '')
  );
}
