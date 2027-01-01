import { describe, it, expect } from 'vitest';
import { makeEnding, endingIds, explainEnding } from '../src/features/studio/endings';
import { boardGroups } from '../src/features/guided-play/analyzer';
import { library, replay, describe as comment } from '../src/features/studio/study';
import { events } from '../src/features/studio/Club';
import { area } from '../src/features/studio/rules';

describe('官子与形势判断', () => {
  const set = endingIds.map((_, i) => makeEnding(i));
  it('60 个不同起点，既有应手、等价，也有脱先占优', () => {
    expect(new Set(set.map((q) => JSON.stringify(q.g.board))).size).toBe(60);
    const outcomes = set
      .slice(40, 50)
      .map((q) => (q.solved.length > 1 ? 'tie' : q.lines[q.solved[0]].taken[0] > 0 ? 'tenuki' : 'reply'));
    expect(outcomes).toEqual([
      'reply',
      'tenuki',
      'reply',
      'reply',
      'tenuki',
      'tie',
      'reply',
      'tie',
      'reply',
      'reply',
    ]);
    expect(set.slice(50).map((q) => q.lines[0].score.difference)).toEqual([
      1, 0.5, -0.5, -1.5, 1, -2, 0.5, -2.5, 3, -2.5,
    ]);
  });
  for (const q of set)
    it(q.id + ' 每一手和终点的面积核算', () => {
      for (const [i, l] of q.lines.entries()) {
        const why = explainEnding(q, i);
        if (why.other !== undefined)
          expect(why.change).toBe(
            (q.actor === 'B' ? 1 : -1) * (l.score.difference - q.lines[why.other].score.difference) || 0,
          );
        expect(why.account).not.toContain('undefined');
        const end = l.frames.at(-1)!;
        expect(end.moves).toHaveLength(l.path.length);
        const groups = boardGroups(end.board);
        expect(groups).toHaveLength(2);
        expect(groups.every((g) => g.liberties.length >= 2)).toBe(true);
        const s = area(end);
        expect(s.blackTotal + s.whiteTotal - s.komi + s.neutralPoints.length).toBe(end.size ** 2);
        expect(s.blackTotal - s.whiteTotal).toBe(l.score.difference);
        expect(s.blackStones + s.whiteStones).toBe(
          q.g.board.flat().filter(Boolean).length +
            l.path.filter((p) => p !== 'pass').length -
            l.taken.reduce((a, b) => a + b, 0),
        );
      }
      if (q.part < 5) expect([1, q.lines.length]).toContain(q.solved.length);
    });
});
describe('全局精讲与社团手卡', () => {
  it('15 盘完整谱，89 次停看，12 个活动', () => {
    expect(library).toHaveLength(15);
    expect(library.flatMap((g) => g.moves)).toHaveLength(1762);
    expect(library.flatMap((g) => g.stops)).toHaveLength(89);
    expect(events).toHaveLength(12);
    expect(events.every((a) => a.slice(0, 9).length === 9 && a.slice(0, 9).every(Boolean))).toBe(true);
    expect(library[7].moves.slice(34, 36)).toEqual(['pass', 'B4']);
    expect(library[7].stops.find((s) => s[1].includes('第一次停手'))?.[0]).toBe(36);
    expect(library[12].moves[126]).toBe('K11');
  });
  for (const [i, g] of library.entries())
    it(g.id + ' 完整重放及逐手说明', () => {
      const state = replay(i);
      expect(state.moves).toHaveLength(g.moves.length);
      if (i < 12) expect(g.moves.slice(-2)).toEqual(['pass', 'pass']);
      else expect(g.src).toContain('cwi.nl/');
      let prev = 0;
      for (const [n, prompt, answer] of g.stops) {
        expect(n).toBeGreaterThan(prev);
        expect(n).toBeLessThanOrEqual(g.moves.length);
        expect(prompt.length).toBeGreaterThan(5);
        expect(answer.length).toBeGreaterThan(12);
        prev = n;
      }
      g.moves.forEach((m, k) => expect(comment(state, k + 1)).toContain(m === 'pass' ? '停' : m));
    });
});
