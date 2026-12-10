import {describe,it,expect} from 'vitest';
import type {GameState,Size} from '../../src/core/content.generated';
import {rulesEngine} from '../../src/core/rules';
import vectors from '../fixtures/rules-vectors.json';
import {snapshotAt,continueHistory,guidedBranch,type ReviewBranch} from '../../src/features/game-review/model';
import {openReviewRecord,parseReviewRecord,branchStoragePort} from '../../src/features/game-review/storage';
import {createAiSessionStore,AI_SESSION_KEY} from '../../src/features/ai-game/storage';
import {guidedSessionJson,parseGuidedSession,GUIDED_SESSION_KEY} from '../../src/features/guided-play/storage';
import {guidedSummary} from '../../src/features/guided-play/model';
import {inspectTactics,samplePlan,sampleComment} from '../../src/features/game-review/analysis';

function value<T>(r:{ok:true;value:T}|{ok:false;error:unknown}):T{if(!r.ok)throw Error(JSON.stringify(r));return r.value;}
const start=(size:Size=9,toPlay:'B'|'W'='B',stones:{row:number;col:number;color:'B'|'W'}[]=[])=>value(rulesEngine.startGame({schemaVersion:1,id:'REVIEW-DEV-START',revision:1,rulesetId:'GO-CLUB-AREA-1',kind:'Position',size,toPlay,stones,history:null,historyPolicy:'fresh-setup'},{mode:'full-game',komi:0,gameId:'REVIEW-DEV-GAME'}));
const move=(g:GameState,row:number,col:number)=>value(rulesEngine.tryMove(g,{type:'place',color:g.toPlay,at:{row,col}})).nextState;
const pass=(g:GameState)=>value(rulesEngine.applyPass(g,g.toPlay)).nextState;
const resign=(g:GameState)=>value(rulesEngine.resign(g,g.toPlay)).nextState;
const memory=()=>{const map=new Map<string,string>();return {map,port:{getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);}}};};
export function forty(){let g=start(13);for(let i=0;i<45;i++)g=move(g,2*Math.floor(i/7),2*(i%7));return resign(g);}
describe('history-preserving independent continuations',()=>{
  it('exactly 40 stones, 20 each, correct turn, all real hashes; does not truncate the original',()=>{
    const source=forty(),original=JSON.stringify(source),r=continueHistory(source,40,'free'),g=r.match.game!;
    expect(g.moves).toHaveLength(40);expect(g.toPlay).toBe('B');expect(g.captures).toEqual({B:0,W:0});expect(g.history.layouts).toHaveLength(41);expect(g.board.flat().filter(x=>x==='B')).toHaveLength(20);expect(g.board.flat().filter(x=>x==='W')).toHaveLength(20);expect(g.board[10][8]).toBe('W');expect(g.redoStack).toEqual([]);
    const continued=move(g,11,11);expect(continued.moves).toHaveLength(41);expect(continued.toPlay).toBe('W');expect(JSON.stringify(source)).toBe(original);expect(rulesEngine.restoreGame(continued).ok).toBe(true);
  });
  it.each([0,1,39,40,45,46])('continues index %s, including initial and terminal indices',i=>{const original=forty(),b=continueHistory(original,i,'free');expect(b.match.game?.phase).toBe('playing');expect(b.match.game?.board).toEqual(i===original.moves.length?original.board:original.undoStack[i].board);expect(b.match.game?.toPlay).toBe(i===original.moves.length?original.toPlay:original.undoStack[i].toPlay);});
  it('restores corner capture counts and undoes only the branch move',()=>{let g=move(move(start(),0,1),0,0);g=move(g,1,0);g=resign(g);const b=continueHistory(g,3,'free').match.game!;expect(b.captures).toEqual({B:1,W:0});expect(b.board[0][0]).toBeNull();const after=move(b,8,8),undo=value(rulesEngine.undo(after));expect(undo.history).toEqual(b.history);expect(undo.captures).toEqual({B:1,W:0});});
  it('ko capture prefix still rejects immediate recapture, also at 5-road guided continuation',()=>{let g=start(5);for(const [r,c] of vectors.ko.sequence)g=move(g,r,c);g=move(g,1,2);const ended=resign(g),b=continueHistory(ended,9,'guided').match.game!;expect(b.captures.B).toBe(1);expect(rulesEngine.tryMove(b,vectors.ko.recapture as any)).toMatchObject({ok:false,error:{code:'SUPERKO'}});expect(b.history).toEqual(g.history);expect(JSON.stringify(ended)).not.toBe(JSON.stringify(b));});
  it('pass is preserved at historical positions; resuming double-pass resets count and keeps history',()=>{let g=move(start(),2,2);g=pass(g);const ended=pass(g);expect(continueHistory(ended,2,'free').match.game?.consecutivePasses).toBe(1);const b=continueHistory(ended,3,'free').match.game!;expect(b.consecutivePasses).toBe(0);expect(b.toPlay).toBe('W');expect(b.history).toEqual(ended.history);expect(b.moves.at(-1)?.type).toBe('resume');expect(ended.phase).toBe('scoring');});
  it('confirmed-score branch retains original stones instead of physically removing annotated dead stones',()=>{let g=move(move(start(),2,2),6,6);g=pass(pass(g));g=value(rulesEngine.confirmScore(g,{deadStones:[{row:2,col:2}],neutralPoints:[],confirmedBy:['B','W']}));const text=JSON.stringify(g),b=continueHistory(g,g.moves.length,'free').match.game!;expect(b.board[2][2]).toBe('B');expect(b.result).toBeNull();expect(b.phase).toBe('playing');expect(b.history).toEqual(g.history);expect(JSON.stringify(g)).toBe(text);});
  it('setup/handicap with White first remains White at zero, suicide remains rejected',()=>{const g=start(9,'W',[{row:0,col:1,color:'B'},{row:1,col:0,color:'B'}]),b=continueHistory(g,0,'free').match.game!;expect(b.toPlay).toBe('W');expect(b.setup.stones).toHaveLength(2);expect(rulesEngine.tryMove(b,{type:'place',color:'W',at:{row:0,col:0}})).toMatchObject({ok:false,error:{code:'SUICIDE'}});});
  it.each([-1,1.2,999])('rejects invalid index %s without mutation',index=>{const g=start(),text=JSON.stringify(g);expect(()=>snapshotAt(g,index)).toThrow();expect(JSON.stringify(g)).toBe(text);});
});
describe('branch and review persistence are separate from original games',()=>{
  it.each([5,9,13,19] as const)('guided branch %s-road with real setup roundtrips',async size=>{
    const {port,map}=memory();
    port.setItem(AI_SESSION_KEY,'original AI sentinel');
    port.setItem(GUIDED_SESSION_KEY,'original guided sentinel');
    const g=start(size,'W',[{row:0,col:0,color:'B'}]);
    const record=await openReviewRecord(port,g,'W','开发测试',0);
    const seed=continueHistory(g,0,'guided');
    const meta:ReviewBranch={id:'BRANCH-test',mode:'guided',index:0,humanColor:'W',difficulty:'standard',floor:0,createdAt:'test'};
    const session=guidedBranch(record,meta,seed.match);
    expect(parseGuidedSession(guidedSessionJson(session))).toMatchObject({ok:true,session:{options:{size,humanColor:'W'},historyBranch:{sourceId:record.id}}});
    expect(guidedSummary(session).humanMoves).toBe(0);
    expect(map.get(AI_SESSION_KEY)).toBe('original AI sentinel');
    expect(map.get(GUIDED_SESSION_KEY)).toBe('original guided sentinel');
  });
  it('AI autosave is independent and the original reopens at the requested cursor',async()=>{
    const {port,map}=memory();
    port.setItem(AI_SESSION_KEY,'source sentinel');
    const game=forty();
    const record=await openReviewRecord(port,game,'W','AI 原局',40);
    const branch=continueHistory(game,40,'free');
    expect(createAiSessionStore(branchStoragePort(port,'BRANCH-isolated')).save(branch.match,{humanColor:'W',difficulty:'standard'}).ok).toBe(true);
    expect(map.get(AI_SESSION_KEY)).toBe('source sentinel');
    const reloaded=await openReviewRecord(port,game,'W','AI 原局',40);
    expect(reloaded).toMatchObject({id:record.id,cursor:40});
    expect(reloaded.game.moves).toEqual(game.moves);
    expect(parseReviewRecord(JSON.stringify(reloaded)).game.board).toEqual(game.board);
  });
  it('rejects a tampered source and reports write failures',async()=>{
    const {port}=memory();
    const record=await openReviewRecord(port,start(),'B','test',0);
    const data=JSON.parse(JSON.stringify(record));
    data.game.captures.B=999;
    expect(()=>parseReviewRecord(JSON.stringify(data))).toThrow();
    await expect(openReviewRecord({getItem:()=>null,setItem:()=>{throw Error('quota');},removeItem:()=>{}},start(),'B','test',0)).rejects.toThrow('quota');
    expect(()=>branchStoragePort(port,'../bad')).toThrow();
  });
});
describe('actual tactical evidence, not simulated AI',()=>{
  it('automatic report finds a legal immediate capture and positive capture; retry points to before the move',async()=>{let g=move(move(move(start(),8,8),0,1),0,0);g=move(g,1,0);g=resign(g);const report=await inspectTactics(g,'B',new AbortController().signal);expect(report.checkedPlacements).toBe(4);const risk=report.moments.find(m=>m.index===3)!;expect(risk.beforeIndex).toBe(2);expect(risk.refutation).toEqual({at:{row:1,col:0},captured:1});expect(report.risks).toBe(1);expect(samplePlan(g,report)).toEqual([2,3]);expect((await inspectTactics(g,'W',new AbortController().signal)).positives).toBe(1);});
  it('no moves produces an honest empty report and no remote plan',async()=>{const g=resign(start()),report=await inspectTactics(g,'B',new AbortController().signal);expect(report.moments).toEqual([]);expect(samplePlan(g,report)).toEqual([]);expect(report.summary).toContain('没有棋盘落子');});
  it('cancellation stops local work and missing engine samples do not invent a verdict',async()=>{const c=new AbortController();c.abort();await expect(inspectTactics(forty(),'B',c.signal)).rejects.toHaveProperty('name','AbortError');expect(sampleComment({index:1,beforeIndex:0,actor:'B',kind:'risk',title:'test',text:'test'},[])).toBeNull();});
});
