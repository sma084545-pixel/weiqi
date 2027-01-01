import {describe, expect, it} from 'vitest';
import {displayCoord, layoutKey} from '../../src/core/coordinates';
import {getGroup, getLiberties, undo, type GameState} from '../../src/core/rules';
import {extendedLessons} from '../../src/features/extended-lessons/data';
import {areaAssumingAlive, continuations, pathOf, play, point, startExample} from '../../src/features/extended-lessons/model';

const examples = extendedLessons.flatMap(l => l.examples);
const scene = (id:string) => examples.find(e => e.position.id === 'POS-EXT-' + id)!;
function run(id: string, moves='') {
  const initial = startExample(scene(id));
  if (!initial.ok) throw new Error(id + ' invalid');
  let state = initial.value;
  for (const coord of moves.split(' ').filter(Boolean)) {
    const trial = play(state, coord);
    if (!trial.ok) throw new Error([id, moves, coord, trial.error.code].join(' '));
    state = trial.value.nextState;
  }
  return state;
}
function liberties(s:GameState, name:string) {
  const r = getLiberties(s.board, point(name,s.size));
  if(!r.ok) throw new Error('bad input');
  return r.value.map(at => displayCoord(at,s.size)).sort();
}
function connects(s: GameState, from:string, to:string){
  const group = getGroup(s.board, point(from,s.size));
  if (!group.ok || !group.value) return false;
  return group.value.stones.some(at => displayCoord(at,s.size) === to);
}

describe('Extended lessons 13–30', () => {
  it('keeps a distinct chapter, explanation, counterexample, transfer task and checks for every route', () => {
    expect(extendedLessons.map(l => l.number)).toEqual(Array.from({length:18},(_,i)=>i+13));
    for (const key of ['goal','explanation','exception','application','review'] as const) {
      expect(new Set(extendedLessons.map(l=>l[key])).size).toBe(18);
    }
    expect(new Set(examples.map(e => e.position.id)).size).toBe(examples.length);
    for (const lesson of extendedLessons) {
      expect(lesson.id).toBe('STAGE-' + lesson.number);
      expect(lesson.examples.length).toBeGreaterThanOrEqual(2);
      expect(new Set(lesson.check).size).toBe(4);
    }
    for (let i=0;i<3;i++) expect(new Set(examples.map(e=>e.hints[i])).size).toBe(examples.length);
  });
  it.each(examples)('valid setup, no ambiguous branch ending, engine-replayable annotations for $title', (e) => {
    const root = startExample(e);
    if (!root.ok) throw Error(root.error.code);
    expect(root.value.moves).toHaveLength(e.lead.length);
    for (const branch of e.lines) {
      expect(branch.moves.length).toBeGreaterThanOrEqual(2);
      expect(branch.notes.length).toBe(branch.moves.length);
      expect(branch.notes.every(note=>note.length>0)).toBe(true);
      let s = root.value;
      for (let i=0; i<branch.moves.length; i++) {
        const step=play(s,branch.moves[i]);
        if(!step.ok) throw new Error(e.position.id+' '+branch.moves[i]+' '+step.error.code);
        const rewound=undo(step.value.nextState);
        expect(rewound.ok && rewound.value.history).toEqual(s.history);
        s=step.value.nextState;
        const path=pathOf(e,s);
        expect(path).toEqual(branch.moves.slice(0,i+1));
        expect(continuations(e,path)).toContain(branch);
      }
      expect(continuations(e,branch.moves)).toEqual([branch]);
    }
  });
  it('checks wall connection, open corner, attacking for profit, and surrender versus escape', () => {
    expect(connects(run('13-B','C5 E5 D4'),'C3','C7')).toBe(true);
    expect(connects(run('13-B','F5 C5 E5'),'C3','C7')).toBe(false);
    expect(connects(run('14-A','D7 E7 E6'),'A6','D9')).toBe(true);
    expect(connects(run('15-A','D4 D6 E5'),'C4','E4')).toBe(true);
    expect(connects(run('15-A','D6 D4 E5'),'C4','E4')).toBe(false);
    expect(run('16-A','G8 C3').captures).toEqual({B:2,W:1});
    expect(connects(run('16-B','F7 E4 F4'),'D5','D3')).toBe(false);
    expect(connects(run('16-B','F7 E4 F4 D4'),'D5','D3')).toBe(true);
    expect(connects(run('17-A','G9 H9 G8'),'G9','G7')).toBe(true);
    expect(connects(run('17-B','F11 F10 E11 E10 D11'),'F11','F9')).toBe(false);
  });
  it('uses the actual ko history before and after a local threat, not just an atari diagram', () => {
    const before=run('19-A');
    expect(liberties(before,'C6')).toEqual(['C7']);
    expect(play(before,'C7')).toEqual(expect.objectContaining({ok:false,error:expect.objectContaining({code:'SUPERKO'})}));
    expect(before.moves.length).toBe(1);
    const after=run('19-A','G4 G7 C7');
    expect(after.captures).toEqual({B:1,W:1});
    expect(play(after,'C6')).toMatchObject({ok:false,error:{code:'SUPERKO'}});
    expect(run('19-B','C7 G7').captures).toEqual({B:1,W:2});
  });
  it('covers both shared liberties, the connection trap, and legal snapback', () => {
    const both=run('20-A');
    expect(liberties(both,'A5')).toEqual(['C2','C4']);
    expect(liberties(both,'E5')).toEqual(['C2','C4']);
    for (const next of ['C4 C2','C2 C4']) {
      expect(run('20-A',next).captures.W).toBe(13);
      expect(run('20-A','停 '+next).captures.B).toBe(12);
    }
    expect(liberties(run('20-B','A4 B5'),'A5')).toEqual(['D5']);
    expect(run('20-B','A4 B5 D5').captures.B).toBe(3);
    expect(run('20-C','A5 A4 A5').captures).toEqual({B:3,W:1});
  });
  it('checks forcing moves, counterthreats, attack direction, and the cost of losing a chain', () => {
    expect(liberties(run('21-A'),'D4')).toEqual(['E5']);
    expect(run('21-A','C3 E5').captures.W).toBe(2);
    expect(liberties(run('21-B','E5'),'E6')).toEqual(['E7']);
    expect(run('21-B','E5 C6 E7').captures.B).toBe(1);
    expect(run('22-A','G3 C5 G6').captures.B).toBe(2);
    expect(liberties(run('22-B','G5 C5'),'C3')).toEqual(['C2']);
    expect(run('27-A','L11 K10').captures.W).toBe(2);
    expect(connects(run('27-B','G11 L11 F11 M11'),'H11','N12')).toBe(true);
    expect(run('28-A','R14 J9').captures).toEqual({B:1,W:4});
    expect(run('28-B','G10 E10 J10').captures.B).toBe(1);
    expect(run('28-B','G10 J10 E10').captures.B).toBe(1);
  });
  it.each([
    ['18-B','C3 停',11,2,10,2,0,1],
    ['18-B','停 C3',10,2,11,2,0,-1],
    ['20-A','停 停',12,0,11,0,2,1],
    ['23-A','C4 C3 C2',11,2,10,2,0,1],
    ['23-A','停 C4 C3 C2',10,2,11,2,0,-1],
    ['23-B','E6 E3',39,2,38,2,0,1],
    ['23-B','E3 E6',38,2,38,3,0,-1],
  ] as const)('checks independent hand totals at %s %s', (id,moves,b,bt,w,wt,neutral,difference)=>{
    const r=areaAssumingAlive(run(id,moves));
    if(!r.ok)throw Error(r.error.code);
    const a=r.value;
    expect([a.blackStones,a.blackTerritory.length,a.whiteStones,a.whiteTerritory.length,a.neutralPoints.length,a.difference]).toEqual([b,bt,w,wt,neutral,difference]);
    expect(a.basis).toBe('teaching-assumption');
  });
  it('compares reviews at the exact position and carries the capstone moves through subsequent diagrams', () => {
    expect(run('29-A','G7 D3').captures.W).toBe(1);
    expect(layoutKey(run('29-B','D3 C2 F7').board)).toEqual(layoutKey(run('29-B','F7 C2 D3').board));
    expect(run('30-A','K16 K4 C10 R10 F4 F5 H4 E4 H5 F3').history).toEqual(run('30-B').history);
    expect(run('30-B','G4 G5 G3').history).toEqual(run('30-C').history);
    expect(liberties(run('30-C','G6 E3'),'F3')).toEqual(['F2']);
  });
});
