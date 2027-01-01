import {EXTREME_MODEL} from '../../core/analysis/ai-contract';
import type {Color,Size} from '../../core/content.generated';
import type {AnalysisErrorCode,AnalysisMove,ReviewAnalysisRequest,ReviewAnalysisResponse} from '../../core/analysis/contract';
import {AnalysisClientError,postToEngine} from './transport';
import {engineScheduler} from './scheduler';
export {AnalysisClientError} from './transport';
const errorMessages:Partial<Record<AnalysisErrorCode,string>>={
  NOT_READY:'引擎仍在启动或重新加载，请稍后手动重试。',BUSY:'分析服务正在忙，请稍后重试。',RATE_LIMITED:'请求较频繁，请稍等再试。',
  TIMEOUT:'这次分析超时了。棋局仍然保留，可稍后重试。',ENGINE_FAILED:'分析引擎暂时不可用，基本对弈和复盘仍可使用。',
  RESULT_MISMATCH:'结果与当前局面不一致，已丢弃。请重新分析。',GAME_NOT_FINISHED:'本局尚未结束，结束后才能进行复盘分析。',
};
const object=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
const count=(value:unknown):value is number=>finite(value)&&Number.isSafeInteger(value)&&value>=0;
const winrate=(value:unknown)=>finite(value)&&value>=0&&value<=1;
function isMove(value:unknown,size:Size):value is AnalysisMove {
  if(!object(value))return false;
  if(value.type==='pass')return true;
  return value.type==='place'&&object(value.at)&&count(value.at.row)&&count(value.at.col)&&value.at.row<size&&value.at.col<size;
}

/** Treat a remote response as untrusted; never render HTML or a mismatched position. */
export function validateAnalysisResponse(value:unknown,positionId:string,size:Size,toPlay:Color):ReviewAnalysisResponse {
  if(!object(value)||value.schemaVersion!==1||value.positionId!==positionId||value.perspective!=='B'||value.toPlay!==toPlay||
    typeof value.requestId!=='string'||!value.requestId||value.requestId.length>200||!winrate(value.blackWinrate)||!finite(value.blackScoreLead)||
    !count(value.visits)||!finite(value.elapsedMs)||value.elapsedMs<0||!object(value.engine)||value.engine.name!=='KataGo'||value.engine.backend!=='Eigen CPU'||
    typeof value.engine.version!=='string'||typeof value.engine.model!=='string'||!count(value.engine.maxVisits)||!Array.isArray(value.candidates)||value.candidates.length>20)
    throw new AnalysisClientError('INVALID_RESPONSE','分析结果格式不完整或与当前局面不一致，已丢弃。');
  const seen=new Set<string>();
  for(const candidate of value.candidates){
    if(!object(candidate)||!count(candidate.order)||!isMove(candidate.move,size)||!count(candidate.visits)||!winrate(candidate.blackWinrate)||
      !finite(candidate.blackScoreLead)||!Array.isArray(candidate.pv)||candidate.pv.length>256||!candidate.pv.every(move=>isMove(move,size)))
      throw new AnalysisClientError('INVALID_RESPONSE','候选变化格式异常，已丢弃。');
    const key=candidate.move.type==='pass'?'pass':`${candidate.move.at.row},${candidate.move.at.col}`;
    if(seen.has(key))throw new AnalysisClientError('INVALID_RESPONSE','分析结果包含重复候选，已丢弃。');seen.add(key);
  }
  return value as unknown as ReviewAnalysisResponse;
}

export async function requestReviewAnalysis(origin:string,request:ReviewAnalysisRequest,toPlay:Color,signal:AbortSignal,fetcher:typeof fetch=fetch,timeoutMs?:number):Promise<ReviewAnalysisResponse> {
  const value=await postToEngine(origin,request,signal,fetcher,errorMessages,timeoutMs);
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  return validateAnalysisResponse(value,request.positionId,request.game.setup.size,toPlay);
}

const schedule=engineScheduler<ReviewAnalysisResponse>();
export async function scheduledReview(origin:string,request:ReviewAnalysisRequest,toPlay:Color,signal:AbortSignal,
  status:(message:string)=>void,expectedModel?:string,refresh=false,fetcher:typeof fetch=fetch){
  const result=await schedule({
    origin,request,signal,status,fetcher,model:expectedModel,refresh,
    async execute(owner,timeoutMs){
      const response=await requestReviewAnalysis(origin,request,toPlay,owner,fetcher,timeoutMs);
      if(expectedModel&&(response.engine.model!==expectedModel||
        (expectedModel===EXTREME_MODEL.name&&response.engine.version!==EXTREME_MODEL.engineVersion)))
        throw new AnalysisClientError('INVALID_RESPONSE','复盘模型与本局设置不符，结果已丢弃，不会自动降级。');
      return response;
    },
  });
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  return validateAnalysisResponse(result,request.positionId,request.game.setup.size,toPlay);
}
