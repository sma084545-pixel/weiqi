import {describe,it,expect} from 'vitest';
import followup from '../../content/advanced-courses/teachback.json';
import {advancedScenes,advancedLessons,sceneById} from '../../src/features/advanced-courses/data';
import {sceneState,replayLine} from '../../src/features/advanced-courses/model';
import {displayCoord,parseCoord} from '../../src/core/coordinates';
import {getLiberties,startGame,tryMove,type GameState} from '../../src/core/rules';
import {STAGES} from '../../src/features/learning-hub/stages';

const liberties=(state:GameState,label:string)=>{
  const result=getLiberties(state.board,parseCoord(label,state.size)!);
  if(!result.ok)throw Error(result.error.code);
  return result.value.map(p=>displayCoord(p,state.size)).sort();
};
const place=(state:GameState,label:string)=>{
  const result=tryMove(state,{color:state.toPlay,type:'place',at:parseCoord(label,state.size)!});
  if(!result.ok)throw Error(result.error.code);
  return result.value.nextState;
};
function fromStage(n:number,toPlay:'B'|'W'='B'){
  const {size,stones}=STAGES[n-1];
  const start=startGame({schemaVersion:1,revision:1,id:'STAGE-CHECK',rulesetId:'GO-CLUB-AREA-1',kind:'Position',size,
    stones:stones.map(([row,col,color])=>({row,col,color})),toPlay,history:null,historyPolicy:'fresh-setup'},
    {gameId:'STAGE-CHECK-GAME',mode:'full-game',komi:0});
  if(!start.ok)throw Error(start.error.code);
  return start.value;
}

describe('Teach-back prompts and worked examples',()=>{
  it('three unique clues per scene, 19 distinct concept takeaways, no placeholders in replays',()=>{
    expect(new Set(advancedScenes.flatMap(s=>s.hints)).size).toBe(111);
    expect(new Set(advancedLessons.flatMap(s=>s.concepts.map(c=>c.takeaway))).size).toBe(19);
    expect(Object.keys(followup.prompts).sort()).toEqual(advancedScenes.map(s=>s.id).sort());
    expect(new Set(Object.values(followup.prompts).map(x=>x.question)).size).toBe(37);
    for(const scene of advancedScenes){
      if(!scene.position.stones.length)expect(scene.hints.join('')).not.toContain('周围敌子');
      for(const line of scene.lines){
        expect(line.notes.join('')).not.toContain('先检查正交连接与对方的气');
        expect(line.outcome).not.toMatch(/\(\d+,\d+\)/);
      }
    }
  });
  it('the newly emptied point E5 is counted after capture in both 4 vs 3 examples',()=>{
    for(const id of ['ADV-09-02','ADV-09-05']){
      const scene=sceneById(id)!;
      const frames=replayLine(scene,scene.lines[0]).states;
      expect(liberties(frames[4],'C5')).toEqual(['B5','C4']);
      expect(liberties(frames[5],'C5')).toEqual(['B5','C4','E5']);
      expect(scene.lines[0].outcome).toContain('三气');
    }
  });
  it('last ladder extension at the bottom has one liberty and the breaker yields three',()=>{
    const ladder=sceneById('ADV-08-02')!,net=sceneById('ADV-08-03')!;
    expect(liberties(replayLine(ladder,ladder.lines[0]).states[22],'C7')).toEqual(['J1']);
    expect(liberties(replayLine(net,net.lines[2]).states[10],'C7')).toEqual(['E3','F3','G4']);
  });
  it('the public-liberty counterexample recalculates both blocks after Black plays',()=>{
    const initial=sceneState(sceneById('ADV-09-04')!);
    if(!initial.ok)throw Error(initial.error.code);
    const played=place(initial.value,'C3');
    expect(liberties(played,'B3')).toEqual(['A3','B2','B4','C2','C4']);
    expect(liberties(played,'D3')).toEqual(['D2','D4','E3']);
  });
  it('worked examples in the first six lessons match the actual diagrams',()=>{
    for(let i=1;i<=6;i++)expect(fromStage(i).size).toBe([5,5,9,5,5,13][i-1]);
    expect(liberties(place(fromStage(1),'C4'),'C3')).toEqual(['B3','B4','C2','C5','D3','D4']);
    const before=fromStage(2);
    expect(liberties(before,'C3')).toEqual(['B4','C5','D4']);
    const escape=['B4','E1','D4','C5'].reduce(place,before);
    expect(liberties(escape,'C3')).toEqual(['B5','D5']);
    expect(place(fromStage(4),'C4').board[1][2]).toBe('B');
    const five=fromStage(5,'W');
    // White closes the twelve external liberties. C3 then captures all eight.
    const outside=['A4','A3','A2','E4','E3','E2','B5','C5','D5','B1','C1','D1'];
    const enclosed=startGame({...five.setup,stones:[...five.setup.stones,...outside.map(l=>({...parseCoord(l,5)!,color:'W' as const}))]},
      {gameId:'EYE-COUNTEREXAMPLE',mode:'full-game',komi:0});
    if(!enclosed.ok)throw Error(enclosed.error.code);
    expect(place(enclosed.value,'C3').captures.W).toBe(8);
  });
});

import {experiments,replayContrast} from '../../src/features/advanced-courses/ContrastLab';
describe('Six one-condition experiments',()=>{
  const endpoints=[
    [[],['C2']],
    [['E3','F4'],['E3','F3','G4']],
    [['C4','E5'],[]],
    [[],['G8']],
    [[],['D11']],
    [['C6','D5','E6'],['C6','D5']]
  ];
  for(const [i,lab] of experiments.entries())it(lab.original+' preserves all other setup points and uses legal moves',()=>{
    const a=replayContrast(lab,0),b=replayContrast(lab,1);
    expect(a).toHaveLength(b.length);
    const diff=a[0].board.flat().filter((v,n)=>b[0].board.flat()[n]!==v).length;
    expect(diff+Number(a[0].toPlay!==b[0].toPlay)).toBe(1);
    expect([a,b].map(states=>liberties(states.at(-1)!,lab.watch))).toEqual(endpoints[i]);
    if(lab.number===12){
      expect(place(a.at(-1)!,'E6').board[3][4]).toBe('W');
      expect(()=>place(b.at(-1)!,'E6')).toThrow('OCCUPIED');
    }
  });
});
