import {describe,it,expect} from 'vitest';
import {displayCoord} from '../../src/core/coordinates';
import type {GameState} from '../../src/core/content.generated';
import {chapters,connectionScenes} from '../../src/features/connection-lesson/scenes';
import {evaluateBridge,startBridge,replayBridge,playAt,inspect,oneMoveJoins} from '../../src/features/connection-lesson/model';

// Authored on the diagrams: all immediate joins or cuts satisfying the stated task.
const expected=[
  ['C3'], ['C4','B3'], ['C3'], ['C3'], ['A4'],
  ['C4'], ['B3'], ['C3'], ['C4'], ['B3'],
  ['C3'], ['C4'], ['C4'], ['E6'], ['C7']
];
const exampleCaptures=[
  [[0],[0,0]],[[0],[0,0,0]],[[0],[0,0]],[[0],[0,0]],[[0],[0,1]],
  [[0],[0,0]],[[0],[0,0]],[[0],[0,0]],[[0],[0,1]],[[0],[0,3]],
  [[1],[0,0]],[[2],[0,0]],[[0],[0,1]],[[0],[0,9]],[[0],[0,1]]
];
const legalMoves=(state:GameState)=>state.board.flatMap((row,r)=>row.flatMap((cell,c)=>{
  if(cell)return [];
  const at={row:r,col:c};
  const move=playAt(state,at);
  return move.ok?[{at,trial:move.value}]:[];
}));

describe('One-ply connection and cut objectives',()=>{
  it('is an independent bank with 15 complete, distinct positions and 45 tailored hints',()=>{
    expect(new Set(connectionScenes.map(s=>s.id)).size).toBe(15);
    expect(new Set(connectionScenes.map(s=>JSON.stringify(s.position.stones))).size).toBe(15);
    expect(new Set(connectionScenes.flatMap(s=>s.hints)).size).toBe(45);
    expect(chapters.map(ch=>connectionScenes.filter(s=>s.chapter===ch).length)).toEqual([5,5,5]);
  });
  connectionScenes.forEach((scene,index)=>{
    it(scene.id+' accepts every solution, and the contrasting replay has the expected captures',()=>{
      const init=startBridge(scene);
      if(!init.ok)throw Error(init.error.code);
      const start=init.value;
      expect(inspect(start,scene.targets,'B').blocks).toHaveLength(scene.targets.length);
      const moves=legalMoves(start);
      expect(moves.filter(({trial})=>evaluateBridge(scene,trial).met)
        .map(({at})=>displayCoord(at,scene.size))).toEqual(expected[index]);
      for(const [i,e] of scene.examples.entries()){
        const line=replayBridge(scene,i,e.moves.length)!;
        expect(line.map(t=>t.event.captured.length)).toEqual(exampleCaptures[index][i]);
        expect(evaluateBridge(scene,line[0]).met).toBe(i===0);
      }
      // Check the fast cut test against a full search of every legal black reply.
      if(scene.aim.kind==='cut')for(const {trial} of moves){
        const state=trial.nextState;
        if(inspect(state,scene.targets,'B').missing.length)continue;
        const literal=legalMoves(state).filter(r=>inspect(r.trial.nextState,scene.targets,'B').joined).map(r=>r.at);
        expect(oneMoveJoins(state,scene.targets)).toEqual(literal);
      }
      expect(start.moves).toHaveLength(0);
    });
  });
  it('same C4 move needs the right conditions to work for White',()=>{
    const a=startBridge(connectionScenes[11]),b=startBridge(connectionScenes[12]);
    if(!a.ok||!b.ok)throw Error('Invalid starting point');
    const c4={row:1,col:2};
    // Counterfactual colour: start a fresh teaching board, do not alter live history.
    const lesson=connectionScenes[11];
    const counterfactual=startBridge({...lesson,position:{...lesson.position,toPlay:'W'}});
    if(!counterfactual.ok)throw Error('Rejected counterfactual');
    expect(playAt(counterfactual.value,c4)).toMatchObject({ok:false,error:{code:'SUICIDE'}});
    const placed=playAt(b.value,c4);
    if(!placed.ok)throw Error(placed.error.code);
    const newGroup=inspect(placed.value.nextState,connectionScenes[12].support,'W');
    expect(newGroup.blocks).toHaveLength(1);
    expect(newGroup.blocks[0].liberties.map(p=>displayCoord(p,5))).toEqual(['D3','C2']);
  });
  it('one wrong side of a diagonal or long chain creates an actual capture threat',()=>{
    for(const n of [10,14]){
      const scene=connectionScenes[n-1];
      const [joined,captured]=replayBridge(scene,1,2)!;
      const black=inspect(joined.nextState,scene.targets,'B');
      expect(black.joined).toBe(true);
      expect(black.blocks[0].liberties).toEqual([scene.examples[1].moves[1]]);
      expect(inspect(captured.nextState,scene.targets,'B').missing).toEqual(scene.targets);
    }
  });
});
