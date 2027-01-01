import {displayCoord} from '../../core/coordinates';
import {getGroup,getLiberties,startGame,tryMove,type Trial} from '../../core/rules';
import type {Color,Coord,GameState} from '../../core/content.generated';
import type {BridgeScene} from './scenes';

const same=(a:Coord,b:Coord)=>a.row===b.row&&a.col===b.col;
export const sideName=(c:Color)=>c==='B'?'黑':'白';
export function startBridge(scene:BridgeScene){
  return startGame(scene.position,{gameId:'STUDY-'+scene.id,mode:'full-game',komi:0});
}

export function playAt(state:GameState,at:Coord){
  return tryMove(state,{type:'place',at,color:state.toPlay});
}

/** Project an actual position onto its marked groups, never inferring life/death. */
export function inspect(state:GameState,points:Coord[],side:Color){
  const blocks:{stones:Coord[];liberties:Coord[]}[]=[];
  const missing:Coord[]=[];
  for(const at of points){
    if(state.board[at.row][at.col]!==side){missing.push(at);continue;}
    if(blocks.some(b=>b.stones.some(p=>same(p,at))))continue;
    const group=getGroup(state.board,at),liberties=getLiberties(state.board,at);
    if(!group.ok||!group.value||!liberties.ok)throw Error('Invalid on-board teaching target');
    blocks.push({stones:group.value.stones,liberties:liberties.value});
  }
  return {blocks,missing,joined:blocks.length===1&&!missing.length};
}

/**
 * Joining in one move requires playing on an empty neighbour of the first
 * group. Capturing can open a gap but never places a friendly stone in it.
 * Check every such move under the actual game's history, including captures.
 */
export function oneMoveJoins(state:GameState,points:Coord[]):Coord[]{
  const {blocks,missing,joined}=inspect(state,points,state.toPlay);
  if(missing.length||joined||!blocks.length)return [];
  return blocks[0].liberties.filter(at=>{
    const move=playAt(state,at);
    return move.ok&&inspect(move.value.nextState,points,state.toPlay).joined;
  });
}

export type BridgeResult={met:boolean;detail:string;reply?:Coord};
export function evaluateBridge(scene:BridgeScene,trial:Trial):BridgeResult{
  const state=trial.nextState;
  const coord=(p:Coord)=>displayCoord(p,state.size);
  const black=inspect(state,scene.targets,'B');
  const aim=scene.aim;
  if(black.missing.length){
    return {met:false,detail:'白提走了目标 '+black.missing.map(coord).join('、')+'。本题要保留黑子，再检查它们能否一手相连。'};
  }
  if(aim.kind==='cut'){
    const replies=oneMoveJoins(state,scene.targets);
    if(replies.length)return {met:false,detail:'黑下一手还有接法，可以走 '+replies.map(coord).join('、')+'。试着替黑把这手走出来。',reply:replies[0]};
    if(scene.support.length){
      const white=inspect(state,scene.support,'W');
      if(!white.joined)return {met:false,detail:'挡住了黑的直接连接，但标出方框的白棋没有接成一块。'};
      if(aim.liberties&&white.blocks[0].liberties.length<aim.liberties)
        return {met:false,detail:'白棋已经接上，但整块只留下一口气，仍有被提的危险。'};
    }
    return {met:true,detail:'黑棋下一手没有直接连接这些目标的合法落点。再走几手，局面仍可能改变。'};
  }
  if(aim.kind==='priority'){
    const atRisk=black.blocks.find(b=>b.liberties.length===1);
    if(atRisk)return {met:false,detail:coord(atRisk.stones[0])+' 所在的棋块还剩一气 '+coord(atRisk.liberties[0])+'。先看看对方能不能从那里提子。',reply:atRisk.liberties[0]};
    return black.blocks.length<scene.targets.length
      ? {met:true,detail:'左上的急所已经处理，四颗目标所在的棋块都有至少两口气。现在可以回头比较右下角。'}
      : {met:false,detail:'各自暂时有气，但仍未让两颗三角黑子实连。'};
  }
  if(!black.joined)return {met:false,detail:'三角黑子还分属 '+black.blocks.length+' 块。请沿同色棋横竖走，看看哪里仍然空着。'};
  const libs=black.blocks[0].liberties;
  if(aim.liberties&&libs.length<aim.liberties){
    return {met:false,detail:'虽然已经接上，却只剩 '+coord(libs[0])+' 这一口气。请替白走到这里，检查整块会怎样。',reply:libs[0]};
  }
  if(aim.captures&&trial.event.captured.length<aim.captures)
    return {met:false,detail:'已连成一块。再查白棋的最后一气，看看能否同时提掉目标数量的白子。'};
  return {met:true,detail:'沿黑棋可走通全部三角。现在这一块有 '+black.blocks[0].stones.length+' 颗棋、'+libs.length+' 口气。'};
}

export function replayBridge(scene:BridgeScene,index:number,count:number){
  const line=scene.examples[index];
  const opened=startBridge(scene);
  if(!opened.ok||!line||count<0||count>line.moves.length)return null;
  const found:Trial[]=[];
  let state=opened.value;
  for(const at of line.moves.slice(0,count)){
    const step=playAt(state,at);
    if(!step.ok)return null;
    found.push(step.value);
    state=step.value.nextState;
  }
  return found;
}
