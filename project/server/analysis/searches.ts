import {createHash,randomUUID} from 'node:crypto';
import type {AiDifficulty} from '../../src/core/analysis/ai-contract';
import type {ReviewAnalysisResponse} from '../../src/core/analysis/contract';
import type {KataGoEngine} from './engine';
import type {Quota} from './limits';
import {ApiError,type PreparedAnalysis} from './position';

const MAX_RESULTS=64,MAX_LISTENERS=16,TTL_MS=90_000;
type Mode = AiDifficulty|'review';
type Source = 'search'|'joined'|'cache';
type Answer = {result:ReviewAnalysisResponse;source:Source};
type Result = Omit<ReviewAnalysisResponse,'requestId'|'positionId'>;
type Entry = {result:Result;expires:number;timer:ReturnType<typeof setTimeout>};
type Completion = {result:Result}|{error:unknown};
type Listener = (completion:Completion)=>void;
type Flight = {controller:AbortController;listeners:Set<Listener>};
const cancelled=()=>new ApiError('CANCELLED',499,'已取消本次分析。');

/** One pool per engine. Only normalized results and opaque keys survive a search. */
export class Searches {
  private readonly cache=new Map<string,Entry>();
  private readonly pending=new Map<string,Flight>();
  constructor(private readonly engine:KataGoEngine, private readonly quota:Quota){}

  private forget(key:string) {
    const entry=this.cache.get(key);
    if(entry){clearTimeout(entry.timer);this.cache.delete(key);}
  }
  clear() {
    for(const key of this.cache.keys())this.forget(key);
    for(const flight of this.pending.values())flight.controller.abort();
  }
  private remember(key:string, result:Result) {
    if(this.cache.size>=MAX_RESULTS)this.forget(this.cache.keys().next().value!);
    const timer=setTimeout(()=>this.cache.delete(key),TTL_MS);
    timer.unref?.();
    this.cache.set(key,{result,expires:Date.now()+TTL_MS,timer});
  }
  private finish(key:string,flight:Flight,completion:Completion) {
    // A new search with the same key may already exist after a last-subscriber abort.
    if(this.pending.get(key)!==flight)return;
    this.pending.delete(key);
    if('result' in completion)this.remember(key,completion.result);
    for(const listener of flight.listeners)listener(completion);
  }
  private async compute(key:string,flight:Flight,prepared:PreparedAnalysis,refund:()=>void) {
    let started=false;
    try {
      const {requestId,positionId,...result}=await this.engine.analyze(
        prepared,flight.controller.signal,()=>{started=true;},
      );
      if(!requestId||positionId!==prepared.request.positionId||result.toPlay!==prepared.state.toPlay||
         result.engine.model!==this.engine.options.model||result.engine.version!==this.engine.options.version) {
        throw new ApiError('RESULT_MISMATCH',502,'引擎结果与请求不符，已丢弃。');
      }
      this.finish(key,flight,{result});
    }catch(error) {
      // Busy, restarting or cancelled in the queue consumed no engine work.
      if(!started)refund();
      this.finish(key,flight,{error});
    }
  }
  async run(prepared:PreparedAnalysis,mode:Mode,ip:string,signal:AbortSignal):Promise<Answer> {
    if(signal.aborted)throw cancelled();
    // Full validation and superko replay always precede lookup. Never use board pixels,
    // a caller's positionId or a partial history as a proxy for a matching search.
    const {request,query,state}=prepared;
    const key=createHash('sha256').update(JSON.stringify([
      this.engine.options.model,this.engine.options.version,mode,query,state.toPlay,
      request.reviewIndex,request.game.events,
    ])).digest('hex');
    const positionId=request.positionId;
    const answer=(result:Result,source:Source):Answer=>({
      result:{...result,positionId,requestId:randomUUID()},source,
    });
    const cached=this.cache.get(key);
    if(cached&&cached.expires>Date.now())return answer(cached.result,'cache');
    if(cached)this.forget(key);
    const running=this.pending.get(key);
    if(running&&running.listeners.size>=MAX_LISTENERS)throw new ApiError('BUSY',429,'正在处理同一局面，请稍后重试。',undefined,2);
    const flight:Flight=running??{controller:new AbortController(),listeners:new Set()};
    const refund=running?null:this.quota.take(ip,mode!=='review');
    return new Promise((resolve,reject)=>{
      const complete:Listener=outcome=>{
        signal.removeEventListener('abort',abort);
        flight.listeners.delete(complete);
        if('error' in outcome)reject(outcome.error);
        else resolve(answer(outcome.result,running?'joined':'search'));
      };
      const abort=()=>{
        complete({error:cancelled()});
        if(!flight.listeners.size) {
          this.pending.delete(key);
          flight.controller.abort();
        }
      };
      flight.listeners.add(complete);
      signal.addEventListener('abort',abort,{once:true});
      if(refund) {
        this.pending.set(key,flight);
        void this.compute(key,flight,prepared,refund);
      }
    });
  }
}
