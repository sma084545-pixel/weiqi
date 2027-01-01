import {EXTREME_MODEL,type AiMoveRequest,type AiMoveResponse} from '../../core/analysis/ai-contract';
import {analysisRequestBody,type ReviewAnalysisRequest,type ReviewAnalysisResponse} from '../../core/analysis/contract';
import manifest from '../../../analysis-engine/engine-manifest.json';
import {AnalysisClientError} from './transport';

type Reply=AiMoveResponse|ReviewAnalysisResponse;
type Status=(message:string)=>void;
type Job<T extends Reply>={
  origin:string;
  request:AiMoveRequest|ReviewAnalysisRequest;
  model?:string;
  signal:AbortSignal;
  status:Status;
  fetcher:typeof fetch;
  refresh?:boolean;
  execute:(signal:AbortSignal,timeoutMs:number)=>Promise<T>;
};
type Shared<T>={controller:AbortController;listeners:Set<Status>;promise:Promise<T>;message:string};
type Cached={at:number;json:string};
type Cooldown={error:AnalysisClientError;until:number};
const cancelled=()=>new DOMException('Aborted','AbortError');
const reuseMs=3*60_000;
const maxRetries=2;
const maxWait=65_000;
// A Mac loopback engine works even if the OS has no external network.
const offline=(origin:string)=>globalThis.navigator?.onLine===false&&
  !['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname);

function countdown(until:number,signal:AbortSignal,show:(seconds:number)=>void){
  return new Promise<void>((resolve,reject)=>{
    let timer:ReturnType<typeof setTimeout>;
    const stop=()=>{clearTimeout(timer);reject(cancelled());};
    const tick=()=>{
      const ms=until-Date.now();
      if(ms<=0){signal.removeEventListener('abort',stop);resolve();return;}
      timer=setTimeout(tick,Math.min(ms,1000));
      show(Math.ceil(ms/1000));
    };
    if(signal.aborted){reject(cancelled());return;}
    signal.addEventListener('abort',stop,{once:true});
    tick();
  });
}

/** Share only identical wire positions. Position IDs are per caller, never part of the game. */
export function engineScheduler<T extends Reply>(){
  // Nothing is persisted. A changed transport gets an independent cache and cooldown.
  const pools=new WeakMap<typeof fetch,{
    cache:Map<string,Cached>;running:Map<string,Shared<T>>;cooldown:Map<string,Cooldown>;
  }>();

  return async(job:Job<T>):Promise<T>=>{
    const {origin,request,signal,fetcher}=job;
    if(signal.aborted)throw cancelled();
    if(!pools.has(fetcher))pools.set(fetcher,{cache:new Map(),running:new Map(),cooldown:new Map()});
    const {cache,running,cooldown}=pools.get(fetcher)!;
    const model=job.model??manifest.model.name;
    const version=model===EXTREME_MODEL.name?EXTREME_MODEL.engineVersion:manifest.engine.version;
    const random='difficulty' in request&&request.difficulty==='relaxed';
    const key=JSON.stringify([origin,model,version,analysisRequestBody({...request,positionId:''})]);
    const now=Date.now();
    for(const [k,v] of cache)if(now<v.at||now-v.at>=reuseMs)cache.delete(k);
    for(const [host,e] of cooldown)if(e.until<=now)cooldown.delete(host);

    if(job.refresh)cache.delete(key);
    const hit=cache.get(key);
    if(hit){
      const value:T=JSON.parse(hit.json);
      return {...value,positionId:request.positionId,requestId:('cached-'+value.requestId).slice(0,200)};
    }

    // Bounds include cold-start waiting and all retries. A client timeout never starts another search.
    async function run(owner:AbortSignal,status:Status):Promise<T>{
      const deadline=now+100_000;
      let connectionWait:Cooldown|undefined;
      for(let attempt=0;;attempt++){
        // A second request may extend the server cooldown while this one waits.
        let wait=connectionWait??cooldown.get(origin);
        while(wait&&wait.until>Date.now()){
          const {until,error}=wait;
          if(until-Date.now()>maxWait||until>deadline-5_000)throw error;
          const cause=error.code==='NETWORK'?'服务暂时无法连接，可能正在启动':
            error.code==='NOT_READY'?'引擎正在启动':error.code==='BUSY'?'引擎正在处理其他棋局':'服务限制了请求频率';
          await countdown(until,owner,n=>status(`${cause}。${n} 秒后${attempt?'自动重试（'+attempt+'/'+maxRetries+'）':'发起请求'}，可以取消。`));
          wait=cooldown.get(origin);
          status('正在等待 KataGo 返回结果，可以取消。');
        }
        connectionWait=undefined;
        if(owner.aborted)throw cancelled();
        if(attempt>0&&offline(origin))throw new AnalysisClientError('NETWORK','当前离线，请联网后手动重试。');
        const remaining=deadline-Date.now();
        if(remaining<=0)throw new AnalysisClientError('TIMEOUT','等待引擎超时，请稍后手动重试。');
        try {
          const value=await job.execute(owner,remaining);
          if(owner.aborted)throw cancelled();
          // Only validated, identified model outputs can be reused. Random play stays random.
          if(!random&&value.engine.model===model&&value.engine.version===version&&value.visits>0){
            const json=JSON.stringify(value);
            if(key.length+json.length<=128_000){
              cache.delete(key);
              if(cache.size>=12)cache.delete(cache.keys().next().value!);
              cache.set(key,{json,at:Date.now()});
            }
          }
          return value;
        } catch(error){
          if(owner.aborted)throw cancelled();
          if(!(error instanceof AnalysisClientError)||error.retryAt===undefined||offline(origin))throw error;
          if(error.retryAt==='backoff'){
            // OPTIONS failures can hide the provider's wake-up page and all headers.
            // Wait once briefly, then allow a full cold start. A manual restart is still possible.
            connectionWait={error,until:Date.now()+(attempt===0?6000:42_000)};
          }else{
            const until=Math.max(error.retryAt,Date.now()+1000,cooldown.get(origin)?.until??0);
            cooldown.set(origin,{error,until});
          }
          if(attempt>=maxRetries)throw error;
        }
      }
    }

    let task=running.get(key);
    if(!task){
      const controller=new AbortController(),listeners=new Set<Status>();
      const broadcast=(message:string)=>{
        current.message=message;
        for(const fn of listeners)fn(message);
      };
      // Subscribe before the first status callback; all subscribers share one retry budget.
      const promise=Promise.resolve().then(()=>run(controller.signal,broadcast)).finally(()=>{
        if(running.get(key)===current)running.delete(key);
      });
      const current:Shared<T>={controller,listeners,promise,message:''};
      task=current;
      running.set(key,task);
    }
    const shared=task;
    const listener:Status=msg=>job.status(msg);
    return new Promise<T>((resolve,reject)=>{
      const detach=()=>{
        signal.removeEventListener('abort',stop);
        shared.listeners.delete(listener);
      };
      const stop=()=>{
        detach();
        if(!shared.listeners.size){
          if(running.get(key)===shared)running.delete(key);
          shared.controller.abort();
        }
        reject(cancelled());
      };
      signal.addEventListener('abort',stop,{once:true});
      shared.listeners.add(listener);
      shared.promise.then(value=>{
        detach();
        if(signal.aborted){reject(cancelled());return;}
        resolve({...value,positionId:request.positionId});
      },error=>{detach();reject(error);});
      if(shared.message)listener(shared.message);
    });
  };
}
