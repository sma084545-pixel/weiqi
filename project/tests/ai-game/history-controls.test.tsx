// @vitest-environment jsdom
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {AiGame} from '../../src/features/ai-game/AiGame';
import {DEFAULT_AI_OPTIONS, emptyAiMatch, startAiGame} from '../../src/features/ai-game/model';
import {playAt, type FullGameMatch} from '../../src/features/full-game/model';

(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot>;
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
});

function openGame(count: number, floor: number) {
  const started = startAiGame(emptyAiMatch());
  if (!started.ok) throw Error('fixture');
  let match: FullGameMatch = started.value;
  for (let n = 0; n < count; n++) {
    const next = playAt(match, {row:n, col:n});
    if (!next.ok) throw Error('fixture move ' + n);
    match = next.value;
  }
  const save = vi.fn();
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<AiGame initial={{match, options:DEFAULT_AI_OPTIONS}} historyFloor={floor}
    embedded={floor > 0} onBranchChange={save}/>));
  const click = (name:string) => {
    const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent === name);
    if (!button) throw Error('Missing control ' + name);
    act(() => button.click());
  };
  const state = () => host.querySelector<HTMLElement>('[data-testid="ai-game"]')!.dataset;
  return {click, state, save, match};
}

describe('AI round history at the current branch origin', () => {
  it.each([0, 2])('restores both moves from floor %i without requesting a fresh AI turn', floor => {
    const {click,state,save,match} = openGame(floor + 2, floor);
    click('撤回最近回合');
    expect(state()).toMatchObject({moveCount:String(floor), paused:'true'});
    click('重做最近回合');
    expect(state()).toMatchObject({moveCount:String(floor+2), turn:'B', paused:'true'});
    expect(save.mock.lastCall?.[0].game.moves).toEqual(match.game!.moves);
    expect(save.mock.lastCall?.[0].game.board).toEqual(match.game!.board);
  });

  it('never rewinds the parent move when only one branch move exists', () => {
    const {click,state,save,match} = openGame(2, 1);
    click('撤回最近回合');
    expect(state()).toMatchObject({moveCount:'1', turn:'W', paused:'true'});
    click('撤回最近回合');
    click('撤回一手');
    expect(save.mock.lastCall?.[0].game.moves).toEqual(match.game!.moves.slice(0, 1));
    click('重做最近回合');
    expect(state()).toMatchObject({moveCount:'2', turn:'B', paused:'true'});
    expect(save.mock.lastCall?.[0].game.moves).toEqual(match.game!.moves);
  });
});
