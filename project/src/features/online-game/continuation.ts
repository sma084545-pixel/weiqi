import type {GameEvent, GameState} from '../../core/content.generated';
import {rulesEngine} from '../../core/rules';
import {sameEvent} from '../game-review/variations';

export const MAX_ONLINE_EVENTS = 2000;
// At most 4,000 ASCII bytes plus the envelope, within the existing WebSocket limit.
const axes = 'abcdefghijklmnopqrs';
export interface ContinuationPoint {step: number; tail: string}

export const validContinuationPoint = ({step, tail}: ContinuationPoint) =>
  Number.isInteger(step) && step >= 0 && typeof tail === 'string' &&
  tail.length % 2 === 0 && step + tail.length / 2 <= MAX_ONLINE_EVENTS && /^(?:[a-s]{2}|-[bw-])*$/.test(tail);

export function handCount(game: GameState) {
  return game.moves.filter(event => event.type === 'place' || event.type === 'pass').length;
}

export function continuationPoint(source: GameState, selected: GameState): ContinuationPoint {
  if (source.komi !== selected.komi || JSON.stringify(source.setup) !== JSON.stringify(selected.setup)) {
    throw Error('此盘面没有可继承的原房间历史。请选择原棋谱或保留原历史的行棋变化。');
  }
  let step = 0;
  const local = selected.moves;
  while (step < source.moves.length && step < local.length && sameEvent(source.moves[step], local[step])) step++;
  const end = local.at(-1)?.type === 'resign' || local.at(-1)?.type === 'confirm-score'
    ? Math.max(step, local.length - 1) : local.length;
  let tail = '';
  for (const event of local.slice(step, end)) {
    if (event.type === 'place') tail += axes[event.at.row] + axes[event.at.col];
    else if (event.type === 'pass') tail += '--';
    else if (event.type === 'resume') tail += event.requestedBy === 'B' ? '-b' : '-w';
    else throw Error('无法继承此变化的行棋历史。');
  }
  const point = {step, tail};
  if (!validContinuationPoint(point)) throw Error('此变化已达到联机记录长度上限。');
  return point;
}

/** Match the original prefix and replay the offered variation before either side may enter. */
export function replayContinuation(source: GameState, point: ContinuationPoint): GameState | null {
  if (!validContinuationPoint(point)) return null;
  const prefix = rulesEngine.historyPrefix(source, point.step);
  if (!prefix.ok) return null;
  let game = prefix.value;
  if (game.phase === 'finished' && !point.tail) {
    const beforeResult = rulesEngine.historyPrefix(game, game.moves.length - 1);
    if (!beforeResult.ok) return null;
    game = beforeResult.value;
  }
  for (let offset = 0; offset < point.tail.length; offset += 2) {
    const [row, col] = point.tail.slice(offset, offset + 2);
    let event: GameEvent;
    if (row === '-' && col === '-') event = {type: 'pass', color: game.toPlay};
    else if (row === '-' && (col === 'b' || col === 'w')) event = {type: 'resume', requestedBy: col === 'b' ? 'B' : 'W'};
    else {
      const at = {row: axes.indexOf(row), col: axes.indexOf(col)};
      if (at.row < 0 || at.col < 0) return null;
      event = {type: 'place', color: game.toPlay, at};
    }
    const added = rulesEngine.applyRecordedEvent(game, event);
    if (!added.ok) return null;
    game = added.value;
  }
  if (game.phase === 'scoring') {
    const resumed = rulesEngine.resumePlay(game, game.toPlay);
    if (!resumed.ok) return null;
    game = resumed.value;
  }
  return game.phase === 'playing' && game.moves.length < MAX_ONLINE_EVENTS ? game : null;
}
