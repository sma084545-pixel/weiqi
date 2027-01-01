import small from './openings/standard.json';
import strong from './openings/extreme.json';
import {AI_DIFFICULTIES,EXTREME_MODEL,type AiMoveRequest,type AiMoveResponse} from './ai-contract';
import {canonical} from './opening-symmetry';
import {rulesEngine} from '../rules';
import type {GameState} from '../content.generated';

// This is a tab preference only. Restarting from a saved game never changes
// its history, difficulty, model or settings.
let enabled=true;
export const usesOpenings=()=>enabled;
export function enableOpenings(next:boolean){enabled=next;}
export function hasOpenings(origin:string|null,level:AiMoveRequest['difficulty']){
  if(level==='relaxed')return false;
  return origin===(level==='extreme'?'https://weiqi-katago-extreme.onrender.com':'https://weiqi-katago.onrender.com');
}
export function openingMove(origin:string,request:AiMoveRequest,game:GameState):AiMoveResponse|null{
  const {difficulty,aiColor,positionId}=request;
  if(!enabled||!hasOpenings(origin,difficulty)||game.moves.length>2||game.mode!=='full-game'||
     game.phase!=='playing'||game.toPlay!==aiColor||game.setup.toPlay!=='B'||game.setup.stones.length||
     game.setup.historyPolicy!=='fresh-setup'||game.setup.history!==null||game.setup.rulesetId!=='GO-CLUB-AREA-1'||
     request.game.komi!==game.komi||request.game.events!==game.moves||request.game.setup!==game.setup)return null;
  const points:number[]=[],n=game.size;
  for(const [i,event] of game.moves.entries()){
    if(event.type!=='place'||event.color!==(i%2?'W':'B'))return null;
    points.push(n*event.at.row+event.at.col);
  }
  const {key,restore}=canonical(points,n);
  const book=difficulty==='extreme'?strong:small;
  if(book.version!==EXTREME_MODEL.engineVersion||
     book.model!==(difficulty==='extreme'?EXTREME_MODEL.name:'g170-b6c96-s175395328-d26788732'))return null;
  const id=[difficulty,game.komi,n,key].join('/');
  const entry=(book.rows as Record<string,number[]>)[id];
  if(!entry)return null;
  const [packed,visits]=entry,maxVisits=AI_DIFFICULTIES[difficulty].visits;
  if(!Number.isInteger(packed)||packed<0||packed>=n*n||!Number.isInteger(visits)||visits<1||visits>maxVisits)return null;
  const p=restore(packed),at={row:Math.floor(p/n),col:p%n};
  if(!rulesEngine.tryMove(game,{type:'place',color:aiColor,at}).ok)return null;
  return {schemaVersion:1,positionId,requestId:'book-'+positionId,aiColor,difficulty,
    move:{type:'place',at},engine:{name:'KataGo',version:book.version,model:book.model,backend:'Eigen CPU',maxVisits},
    visits,elapsedMs:0};
}
