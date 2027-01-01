import type {AiMoveRequest} from '../../core/analysis/ai-contract';
import {analysisRequestBody,type AnalysisErrorCode,type ReviewAnalysisRequest} from '../../core/analysis/contract';

type Code=AnalysisErrorCode|'NETWORK'|'INVALID_RESPONSE';
export class AnalysisClientError extends Error {
  constructor(public readonly code:Code,message:string,public readonly retryAt?:number|'backoff'){
    super(message);
    this.name='AnalysisClientError';
  }
}

function retryAfter(header:string|null,now:number):number|undefined {
  if(!header)return;
  const value=header.trim();
  // A very long wait is not permission to retry early. The scheduler will decline it.
  const until=/^\d+$/.test(value)?now+Number(value)*1000:
    /GMT$/i.test(value)?Date.parse(value):NaN;
  if(Number.isSafeInteger(until))return Math.max(now,until);
}

type Request=ReviewAnalysisRequest|AiMoveRequest;
type Messages=Partial<Record<AnalysisErrorCode,string>>;
const cancelled=()=>new DOMException('Aborted','AbortError');
const unavailable='暂时无法连接引擎，棋局已保留。可以稍后重试。';
const malformed='引擎响应无法读取，已保留原棋局。';

/** One POST only. Only a recoverable failure carries a retry time. */
export async function postToEngine(
  origin:string, request:Request, signal:AbortSignal, fetcher:typeof fetch, messages:Messages,
  timeoutMs=100_000,
):Promise<unknown> {
  if(signal.aborted)throw cancelled();
  const ai='difficulty' in request;
  const path=ai?'/api/ai-move':'/api/analyze';
  const body=analysisRequestBody(request);
  const controller=new AbortController();
  const stop=()=>controller.abort();
  signal.addEventListener('abort',stop,{once:true});
  const timer=setTimeout(stop,timeoutMs);
  try {
    let response:Response;
    try {
      response=await fetcher(origin+path,{
        method:'POST',headers:{'Content-Type':'application/json'},body,
        signal:controller.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
      });
    } catch {
      // A sleeping host can reject OPTIONS before the browser sees an HTTP status.
      throw new AnalysisClientError('NETWORK',unavailable,'backoff');
    }
    if(ai&&response.status===404)throw new AnalysisClientError('ENGINE_FAILED','AI 服务正在更新，尚未提供对弈接口。可先使用双人对弈，或稍后重试。');
    const text=await response.text();
    if(signal.aborted||controller.signal.aborted)throw cancelled();
    if(text.length>1_000_000)throw new AnalysisClientError('INVALID_RESPONSE','引擎响应过大，已停止读取。');
    let value;
    try {value=JSON.parse(text);}
    catch {if(response.ok)throw new AnalysisClientError('INVALID_RESPONSE',malformed);}
    if(response.ok)return value;
    const now=Date.now();
    const code=typeof value?.error?.code==='string'?value.error.code as AnalysisErrorCode:null;
    const hint=retryAfter(response.headers.get('Retry-After'),now);
    if(code){
      // Older services can explicitly decline with BUSY but give no safe time to retry.
      // Never repeat invalid input, a service-side timeout, or a model mismatch.
      const transient=(response.status===429||response.status===503)
        &&(code==='RATE_LIMITED'||code==='BUSY'||code==='NOT_READY');
      const retryAt=transient?(hint??(code==='RATE_LIMITED'?now+15_000:undefined)):undefined;
      const message=Object.hasOwn(messages,code)?messages[code]:undefined;
      throw new AnalysisClientError(code,message??'引擎未完成请求，棋局保持不变。',retryAt);
    }
    // Some gateways reply with an HTML page rather than the JSON API.
    if(response.status===429)throw new AnalysisClientError('RATE_LIMITED','引擎请求较多，请稍后再试。',hint??now+15_000);
    const startup=response.status===502||response.status===503;
    throw new AnalysisClientError('NETWORK',unavailable,startup?(hint??'backoff'):undefined);
  } catch (error) {
    if(signal.aborted)throw cancelled();
    if(controller.signal.aborted)throw new AnalysisClientError('TIMEOUT','等待引擎超时，已保留棋局。请稍后手动重试。');
    if(error instanceof AnalysisClientError)throw error;
    // Don't repeat a POST after the gateway already started returning its result.
    throw new AnalysisClientError('NETWORK',unavailable);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort',stop);
  }
}
