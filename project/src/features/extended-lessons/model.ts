import { displayCoord, parseCoord } from '../../core/coordinates';
import {
  applyPass, scoreArea, startGame, tryMove, RULE_ERROR_ZH,
  type Color, type Coord, type GameState, type Position, type Size,
} from '../../core/rules';

export type Line = { moves: string[]; notes: string[]; outcome: string };
export type Example = {
  title: string;
  position: Position;
  lead: string[];
  prompt: string;
  hints: [string, string, string];
  lines: [Line, Line, ...Line[]];
  count: boolean | 'after-passes';
};
export type Chapter = {
  number: number;
  title: string;
  english: string;
  goal: string;
  explanation: string;
  exception: string;
  examples: [Example, Example, ...Example[]];
  check: [question: string, correct: string, distractor: string, explanation: string];
  application: string;
  review: string;
};
export type Lesson = Chapter & { schemaVersion: 1; revision: number; rulesetId: 'GO-CLUB-AREA-1'; id: string };

const tokens = (s: string) => s.trim() ? s.trim().split(/\s+/) : [];
export function point(label: string, size: Size): Coord {
  const at = parseCoord(label, size);
  if (!at) throw new Error(`Invalid coordinate ${label} on ${size}x${size}`);
  return at;
}
export function line(moves: string, notes: string, outcome: string): Line {
  return { moves: tokens(moves), notes: notes.split('|'), outcome };
}

/** Compact original layouts use display coordinates, converted to the same Position as every other lesson. */
export function example(
  id: string, title: string, size: Size, black: string, white: string, prompt: string,
  hints: Example['hints'], lines: Example['lines'],
  options: { first?: Color; lead?: string; count?: Example['count'] } = {},
): Example {
  const stones = (s: string, color: Color) => tokens(s).map(c => ({ ...point(c, size), color }));
  return {
    title, prompt, hints, lines,
    lead: tokens(options.lead ?? ''), count: options.count ?? false,
    position: {
      schemaVersion: 1, id: 'POS-EXT-' + id, kind: 'Position', rulesetId: 'GO-CLUB-AREA-1', revision: 1,
      size, stones: [...stones(black, 'B'), ...stones(white, 'W')], toPlay: options.first ?? 'B',
      historyPolicy: 'fresh-setup', history: null,
    },
  };
}
export function lesson(chapter: Chapter): Lesson {
  return { ...chapter, id: 'STAGE-' + chapter.number, schemaVersion: 1, revision: 1, rulesetId: 'GO-CLUB-AREA-1' };
}

export function play(state: GameState, move: string) {
  return move === '停' ? applyPass(state, state.toPlay) :
    tryMove(state, { type: 'place', color: state.toPlay, at: point(move, state.size) });
}
export function startExample(scene: Example) {
  const root = startGame(scene.position, { mode: 'full-game', komi: 0, gameId: 'TRY-' + scene.position.id });
  if (!root.ok) return root;
  let state = root.value;
  // A ko example must retain the pre-capture layout in the engine's actual history.
  for (const move of scene.lead) {
    const trial = play(state, move);
    if (!trial.ok) return trial;
    state = trial.value.nextState;
  }
  return { ok: true as const, value: state };
}
export function pathOf(scene: Example, state: GameState) {
  return state.moves.slice(scene.lead.length).map(m => m.type === 'place' ? displayCoord(m.at, state.size) : '停');
}
export function continuations(scene: Example, history: string[]) {
  return scene.lines.filter(branch => history.every((m, i) => m === branch.moves[i]));
}
export function areaAssumingAlive(state: GameState) {
  return scoreArea({
    board: state.board, komi: state.komi, basis: 'teaching-assumption',
    agreement: { confirmedBy: [], deadStones: [], neutralPoints: [] },
    assumptions: ['所列变化结束后双方同意保留盘上全部棋子。这里比较面积，未替双方判定死活。'],
  });
}
export const colorName = (color: Color) => color === 'B' ? '黑' : '白';
export function explainRejection(code: keyof typeof RULE_ERROR_ZH) {
  return RULE_ERROR_ZH[code] + ' 棋盘和轮次保留。';
}
