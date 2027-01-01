import {afterEach,describe,expect,it} from 'vitest';
import {makeAiMoveRequest,type AiDifficulty} from '../../src/core/analysis/ai-contract';
import {canonical,orient} from '../../src/core/analysis/opening-symmetry';
import {openingMove,enableOpenings} from '../../src/core/analysis/opening-book';
import {startAiGame,emptyAiMatch} from '../../src/features/ai-game/model';
import {rulesEngine} from '../../src/core/rules';
import small from '../../src/core/analysis/openings/standard.json';
import strong from '../../src/core/analysis/openings/extreme.json';
import manifest from '../../analysis-engine/engine-manifest.json';
import extreme from '../../analysis-engine/extreme-manifest.json';
const service=(level:string)=>level==='extreme'?'https://weiqi-katago-extreme.onrender.com':'https://weiqi-katago.onrender.com';
function start(size:number,komi:number){
  const m=emptyAiMatch();
  const r=startAiGame({...m,setup:{...m.setup,size:size as 5|9|13|19,komi}});
  if(!r.ok||!r.value.game)throw Error('invalid setup');
  return r.value.game;
}
afterEach(()=>enableOpenings(true));
describe('KataGo prepared openings',()=>{
  it('is bound to the shipped model files and versions',()=>{
    expect(small.sha256).toBe(manifest.model.sha256);
    expect(strong.sha256).toBe(extreme.model.sha256);
    expect(small.version).toBe(manifest.engine.version);
    expect(strong.version).toBe(manifest.engine.version);
  });
  for(const book of [small,strong]){
    it('replays every stored result for '+book.model+' on the full rules engine',()=>{
      const rows=Object.entries(book.rows) as [string,number[]][];
      expect(rows.length).toBeGreaterThan(0);
      for(const [id,[point,visits]] of rows){
        const [level,k,n,key]=id.split('/'),size=Number(n);
        let game=start(size,Number(k));
        for(const p of key?key.split('.').map(Number):[]){
          const r=rulesEngine.tryMove(game,{type:'place',color:game.toPlay,at:{row:Math.floor(p/size),col:p%size}});
          if(!r.ok)throw Error('bad line '+id);
          game=r.value.nextState;
        }
        const req=makeAiMoveRequest(game,game.toPlay==='W'?'B':'W',level as AiDifficulty,id);
        const result=openingMove(service(level),req,game);
        if(point===-1){expect(result).toBeNull();continue;}
        expect(result,id).toMatchObject({positionId:id,visits,engine:{model:book.model},
          move:{type:'place',at:{row:Math.floor(point/size),col:point%size}}});
      }
    },30000);
  }
  it('inverts every whole-history orientation on all board sizes',()=>{
    for(const n of [5,9,13,19])for(const op of [0,1,2,3,4,5,6,7]){
      const path=[1,n+2,n*n-1].map(p=>orient(p,n,op)), normalized=canonical(path,n);
      expect(normalized.key.split('.').map(Number).map(normalized.restore)).toEqual(path);
    }
  });
  it('uses only supported searches and respects the explicit switch',()=>{
    const g=start(9,0);
    for(const level of ['standard','extreme','challenge','relaxed'] as const){
      const req=makeAiMoveRequest(g,'W',level,'open');
      expect(!!openingMove(service(level),req,g)).toBe(level!=='relaxed');
      expect(openingMove('http://127.0.0.1:4282',req,g)).toBeNull();
      expect(openingMove(service(level),req,{...g,komi:0.5})).toBeNull();
      enableOpenings(false);
      expect(openingMove(service(level),req,g)).toBeNull();
      enableOpenings(true);
    }
    const passed=rulesEngine.applyPass(g,g.toPlay);
    if(!passed.ok)throw Error('unexpected pass failure');
    const next=passed.value.nextState;
    expect(openingMove(service('standard'),makeAiMoveRequest(next,'B','standard','passed'),next)).toBeNull();
  });
});
