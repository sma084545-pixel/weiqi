import {describe, expect, it} from 'vitest';
import type {GameState, Position} from '../../src/core/content.generated';
import {rulesEngine, type Result} from '../../src/core/rules';
import {makeVariationReviewRequest} from '../../src/core/analysis/contract';
import {prepareAnalysis} from '../../server/analysis/position';
import {createAiSessionStore} from '../../src/features/ai-game/storage';
import {continueHistory} from '../../src/features/game-review/model';
import {branchStoragePort, commitReviewRecord, loadReviewRecord, openReviewRecord, parseReviewRecord} from '../../src/features/game-review/storage';
import {appendVariationEvents, attachVariation, lineById, newVariation, replaceVariation, resumableVariation, reviewPath, shownGame, variationSubtree,
  type PlayVariation, type SetupVariation} from '../../src/features/game-review/variations';

const value = <T>(result: Result<T>): T => {
  if (!result.ok) throw Error(result.error.code);
  return result.value;
};
const setup: Position = {schemaVersion: 1, id: 'POS-TEST-TREE', revision: 1, rulesetId: 'GO-CLUB-AREA-1', kind: 'Position',
  size: 5, toPlay: 'B', stones: [], historyPolicy: 'fresh-setup', history: null};
const start = () => value(rulesEngine.startGame(setup, {mode: 'full-game', komi: 0.5, gameId: 'GAME-TEST-TREE'}));
const play = (game: GameState, row: number, col: number) =>
  value(rulesEngine.tryMove(game, {type: 'place', color: game.toPlay, at: {row, col}})).nextState;
const resign = (game: GameState) => value(rulesEngine.resign(game, game.toPlay)).nextState;
const pass = (game: GameState) => value(rulesEngine.applyPass(game, game.toPlay)).nextState;
const memory = () => {
  const map = new Map<string, string>();
  return {getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => {map.set(key, value);},
    removeItem: (key: string) => {map.delete(key);}};
};

describe('local tree replay and compatibility', () => {
  it('keeps sibling moves and grandchildren when revising a parent after undo', async () => {
    const port = memory();
    const original = resign(play(start(), 2, 2));
    const base = await openReviewRecord(port, original, 'B', 'tree fixture', 1);
    const sibling = newVariation(base, {lineId: null, step: 1}, 'variation') as PlayVariation;
    let record = attachVariation(base, sibling);
    const path = reviewPath(record, sibling.id);
    if (path.kind !== 'game') throw Error();
    record = appendVariationEvents(record, sibling, play(path.game, 0, 1));
    const old = lineById(record, sibling.id) as PlayVariation;
    const child = newVariation(record, {lineId: sibling.id, step: 1}, 'variation');
    record = attachVariation(record, child);
    record = appendVariationEvents(record, old, play(shownGame(path, 0), 4, 3));
    const revisedId = record.activeId!;
    expect(variationSubtree(record, sibling.id).size).toBe(3);
    await commitReviewRecord(port, {...record, revision: 2}, 1);
    const persisted = loadReviewRecord(port, base.id);
    const oldPath = reviewPath(persisted, child.id);
    const newPath = reviewPath(persisted, revisedId);
    expect(oldPath.kind === 'game' && oldPath.game.board[0][1]).toBe('W');
    expect(newPath.kind === 'game' && newPath.game.board[4][3]).toBe('W');
    expect(newPath.kind === 'game' && newPath.game.board[0][1]).toBeNull();
    expect(persisted.game.moves).toEqual(original.moves);
    await expect(commitReviewRecord(port, {...record, revision: 2}, 1)).rejects.toThrow('其他页面');
  });

  it('keeps invalid setup sketches separate and starts a validated new history with an explicit color', async () => {
    const record = await openReviewRecord(memory(), start(), 'B', 'setup fixture', 0);
    const sketch = newVariation(record, {lineId: null, step: 0}, 'setup') as SetupVariation;
    const edits: SetupVariation['edits'] = [{at:{row:0,col:0},stone:'W'}, {at:{row:0,col:1},stone:'B'},
      {at:{row:1,col:0},stone:'B'}];
    const withSketch = attachVariation(record,{...sketch, edits, cursor: 3});
    const bad = newVariation(withSketch, {lineId: sketch.id, step: 3}, 'pair', undefined, 'W');
    expect(() => attachVariation(withSketch, bad)).toThrow('无气');
    const fixed = replaceVariation(withSketch,{...sketch, edits:[...edits,{at:{row:0,col:0},stone:null}], cursor:4});
    const line = newVariation(fixed,{lineId:sketch.id,step:4},'pair',undefined,'W');
    const path = reviewPath(attachVariation(fixed,line),line.id);
    expect(path.kind === 'game' && path.game).toMatchObject({toPlay:'W',komi:0.5,captures:{B:0,W:0},moves:[]});
    expect(path.kind === 'game' && path.game.history.layouts.length).toBe(1);
  });

  it('replays prior AI branch records and keeps their redo and original storage', async () => {
    const port = memory();
    const original = resign(play(start(), 0, 0));
    const record = await openReviewRecord(port, original, 'W', 'old fixture', 1);
    const seed = continueHistory(original, 1, 'free');
    const one = play(seed.match.game!, 4, 4);
    const undone = value(rulesEngine.undo(one));
    const legacy = {id:'BRANCH-old',mode:'free' as const,index:1,humanColor:'W' as const,difficulty:'standard' as const,
      floor:seed.floor,createdAt:'2026-11-04'};
    port.setItem('go-club:full-game:review:' + record.id, JSON.stringify({...record,branches:[legacy]}));
    expect(createAiSessionStore(branchStoragePort(port, legacy.id)).save({...seed.match, game:undone},
      {humanColor:'W',difficulty:'standard'}).ok).toBe(true);
    const result = loadReviewRecord(port, record.id);
    expect(result.branches).toHaveLength(0);
    expect(result.variations?.[0]).toMatchObject({id:legacy.id,mode:'ai',cursor:0,events:[{color:'W'}]});
    const path=reviewPath(result,legacy.id);
    if(path.kind!=='game')throw Error();
    expect(value(rulesEngine.redo(resumableVariation(path,0))).board[4][4]).toBe('W');
    expect(createAiSessionStore(branchStoragePort(port, legacy.id)).load().ok).toBe(true);
    expect(result.game.moves).toEqual(original.moves);
  });

  it('rejects cycles and out-of-range fork pointers in a stored tree', async () => {
    const record = await openReviewRecord(memory(), start(), 'B', 'bad tree', 0);
    const line = newVariation(record, {lineId: null, step: 0}, 'variation');
    expect(() => parseReviewRecord(JSON.stringify({...record, variations:[{...line, fork:{lineId:line.id, step:0}}]}))).toThrow('校验');
    expect(() => parseReviewRecord(JSON.stringify({...record, variations:[{...line, fork:{lineId:null, step:9}}]}))).toThrow('校验');
  });

  it('sends the exact selected branch prefix to the existing analysis endpoint', () => {
    const root=play(start(),0,0);
    const game=play(root,4,4);
    for (const source of [game,pass(pass(game)),resign(game)]) {
      const step=source.moves.length;
      const request=makeVariationReviewRequest(source,step,'review-path');
      const result=prepareAnalysis(request);
      expect(result.state).toMatchObject({board:source.board,history:source.history,toPlay:source.toPlay,phase:source.phase});
      expect(result.query.moves).toEqual(source.moves.filter(event=>event.type==='place'||event.type==='pass').map(event=>
        [event.color,event.type==='pass'?'pass':event.color==='B'?'A5':'E1']));
    }
    expect(prepareAnalysis(makeVariationReviewRequest(game,1,'review-before')).state.board[4][4]).toBeNull();
    expect(game.moves).toHaveLength(2);
  });
});
