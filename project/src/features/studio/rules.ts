import type { Coord, GameState, Position, Size, Color, StoneValue } from '../../core/content.generated';
import { rulesEngine as engine, RULE_ERROR_ZH, type Result } from '../../core/rules';
import { parseCoord, displayCoord } from '../../core/coordinates';
export function must<T>(r: Result<T>): T {
  if (!r.ok) throw Error(RULE_ERROR_ZH[r.error.code]);
  return r.value;
}
export const nameOf = (c: Color) => (c === 'B' ? '黑' : '白');
export function start(id: string, size: Size, rows: string[] = [], toPlay: Color = 'B', komi = 0) {
  const stones = rows.flatMap((line, row) =>
    Array.from(line).flatMap((c, col) => (c === 'B' || c === 'W' ? [{ row, col, color: c as Color }] : [])),
  );
  const setup: Position = {
    schemaVersion: 1,
    id: 'POS-' + id,
    kind: 'Position',
    revision: 1,
    rulesetId: 'GO-CLUB-AREA-1',
    size,
    stones,
    toPlay,
    historyPolicy: 'fresh-setup',
    history: null,
  };
  return must(engine.startGame(setup, { mode: 'full-game', komi, gameId: 'GAME-' + id }));
}
export const point = (s: string, size: Size) => {
  const p = parseCoord(s, size);
  if (!p) throw Error('无效坐标 ' + s);
  return p;
};
export function step(g: GameState, s: string) {
  return must(
    s === 'pass'
      ? engine.applyPass(g, g.toPlay)
      : engine.tryMove(g, { type: 'place', at: point(s, g.size), color: g.toPlay }),
  );
}
export function area(g: GameState, deadStones: Coord[] = []) {
  return must(
    engine.scoreArea({
      board: g.board,
      agreement: { confirmedBy: [], deadStones, neutralPoints: [] },
      komi: g.komi,
      basis: 'teaching-assumption',
      assumptions: ['给定教学变化后按标注处理死子，其余棋子按活子计。'],
    }),
  );
}
export function localResult(board: readonly (readonly StoneValue[])[], at: Coord, size: Size) {
  const libs = must(engine.getLiberties(board, at));
  const group = must(engine.getGroup(board, at));
  return { libs: libs.map((c) => displayCoord(c, size)), count: group?.stones.length ?? 0 };
}
export const scoreText = (n: number) =>
  n === 0 ? '双方持平' : (n > 0 ? '黑' : '白') + '多 ' + Math.abs(n) + ' 点';
