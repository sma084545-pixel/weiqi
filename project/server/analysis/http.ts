import {createServer,type IncomingMessage,type ServerResponse} from 'node:http';
import type {KataGoEngine} from './engine';
import {isIP} from 'node:net';
import {Quota,searchQuota,type SearchRates} from './limits';
import {Searches} from './searches';
import {ApiError,prepareAnalysis} from './position';
import {prepareAiMove,selectAiMove} from './ai';
import {APP_VERSION} from '../../src/core/version';
import {EXTREME_MODEL} from '../../src/core/analysis/ai-contract';

export const MAX_BODY_BYTES=256_000;
export const LOCAL_APP_ORIGINS=['http://127.0.0.1:4190','http://localhost:4190','http://127.0.0.1:4191','http://localhost:4191'] as const;
export function createAnalysisServer(engine:KataGoEngine,origin:string,options:SearchRates & {
  additionalOrigins?:readonly string[]; behindRender?:boolean;
}={}){
  const extreme=engine.options.model===EXTREME_MODEL.name&&engine.options.version===EXTREME_MODEL.engineVersion;
  const difficulties=extreme?['extreme']:['relaxed','standard','challenge'];
  const allowedOrigins=new Set([origin,...options.additionalOrigins??[]]);
  const searches=new Searches(engine,searchQuota(extreme,options));
  // Separate burst protection bounds request parsing and replay even for untrusted input.
  const ingress=new Quota({globalPerMinute:360,aiRatePerMinute:120,ratePerMinute:120},{global:72,ai:32,review:32});
  function clientIp(req:IncomingMessage) {
    // Direct local connections must not be able to choose their own quota key.
    const forwarded=req.headers['x-forwarded-for'];
    const last=typeof forwarded==='string'?forwarded.split(',').at(-1)!.trim():'';
    if(options.behindRender&&isIP(last))return last;
    return req.socket.remoteAddress??'unknown';
  }
  const server=createServer({requestTimeout:15_000,headersTimeout:10_000,maxHeaderSize:8192},async(req,res)=>{
    req.on('error',()=>{});
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Vary','Origin');
    const send=(status:number,body:unknown)=>{if(res.destroyed||res.writableEnded)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));};
    try{
      const caller=req.headers.origin;
      if(caller&&!allowedOrigins.has(caller))throw new ApiError('ORIGIN_DENIED',403,'此来源不允许调用分析接口。');
      if(caller&&allowedOrigins.has(caller)){res.setHeader('Access-Control-Allow-Origin',caller);res.setHeader('Access-Control-Expose-Headers','Retry-After, X-Analysis-Source');}
      const path=new URL(req.url??'/',`http://${req.headers.host??'localhost'}`).pathname;
      if(req.method==='OPTIONS'){
        if(path!=='/api/analyze'&&path!=='/api/ai-move')throw new ApiError('INVALID_REQUEST',404,'没有这个接口。');
        const method=req.headers['access-control-request-method'];const headers=req.headers['access-control-request-headers'];
        if(method!=='POST'||(headers&&String(headers).split(',').some(h=>h.trim().toLowerCase()!=='content-type')))throw new ApiError('INVALID_REQUEST',400,'不支持此预检设置。');
        res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Max-Age','600');res.writeHead(204);res.end();return;
      }
      if(req.method==='GET'&&(path==='/healthz'||path==='/readyz')){const health=engine.health();
        if(path==='/readyz'&&!health.ready)res.setHeader('Retry-After','3');
        send(path==='/readyz'&&!health.ready?503:200,{...health,appVersion:APP_VERSION,apiVersion:2,features:['review','ai-move'],aiDifficulties:difficulties});return;}
      if(req.method!=='POST'||(path!=='/api/analyze'&&path!=='/api/ai-move'))throw new ApiError('INVALID_REQUEST',404,'没有这个接口。');
      const ip=clientIp(req);
      ingress.take(ip,false);
      if(!/^application\/json(?:;|$)/i.test(String(req.headers['content-type']??'')))throw new ApiError('INVALID_REQUEST',415,'请使用 JSON 请求。');
      const length=req.headers['content-length'];if(length&&(!/^\d+$/.test(length)||Number(length)>MAX_BODY_BYTES))throw new ApiError('BODY_TOO_LARGE',413,'棋局文件过大；当前分析仅接受 256 KB 以内的起点与着法。');
      if(!engine.health().ready)throw new ApiError('NOT_READY',503,'引擎正在启动或恢复，请稍后手动重试。');
      const controller=new AbortController();
      req.once('aborted',()=>controller.abort());res.once('close',()=>{if(!res.writableEnded)controller.abort();});
      const body=await readBody(req,MAX_BODY_BYTES,controller.signal);
      let input:unknown;try{input=JSON.parse(body);}catch{throw new ApiError('INVALID_REQUEST',400,'请求不是有效 JSON。');}
      if(path==='/api/ai-move'){
        const ai=prepareAiMove(input,engine.options.maxVisits);
        if(!difficulties.includes(ai.request.difficulty))throw new ApiError('MODEL_UNAVAILABLE',409,'当前服务没有所选模型，不会自动降级。','/difficulty');
        const {result,source}=await searches.run(ai.prepared,ai.request.difficulty,ip,controller.signal);
        res.setHeader('X-Analysis-Source',source);
        send(200,selectAiMove(result,ai.request));
      }else{
        const prepared=prepareAnalysis(input,engine.options.maxVisits);
        if(extreme)prepared.query.overrideSettings={maxTime:30};
        const {result,source}=await searches.run(prepared,'review',ip,controller.signal);
        res.setHeader('X-Analysis-Source',source);
        send(200,result);
      }
    }catch(error){
      const known=error instanceof ApiError?error:new ApiError('ENGINE_FAILED',500,'分析未完成，原对局未改变。');
      if(!req.readableEnded)req.resume();
      if(known.status===429||known.status===503)res.setHeader('Retry-After',String(known.retryAfter??3));
      send(known.status,{error:{code:known.code,message:known.message,...(known.field?{field:known.field}:{})}});
    }
  });
  server.once('close',()=>searches.clear());
  return server;
}
function readBody(req:IncomingMessage,max:number,signal:AbortSignal):Promise<string>{return new Promise((resolve,reject)=>{
  let total=0;const chunks:Buffer[]=[];
  const clean=()=>{clearTimeout(timer);req.off('data',data);req.off('end',end);req.off('error',error);signal.removeEventListener('abort',aborted);};
  const fail=(reason:Error)=>{clean();req.resume();reject(reason);};
  const data=(chunk:Buffer)=>{total+=chunk.length;if(total>max){fail(new ApiError('BODY_TOO_LARGE',413,'请求体超过 256 KB。'));return;}chunks.push(chunk);};
  const end=()=>{clean();resolve(Buffer.concat(chunks).toString('utf8'));};
  const error=()=>fail(new ApiError('INVALID_REQUEST',400,'请求传输中断。'));
  const aborted=()=>fail(new ApiError('CANCELLED',499,'请求已取消。'));
  const timer=setTimeout(()=>fail(new ApiError('TIMEOUT',408,'上传棋局超时，请重试。')),10_000);
  req.on('data',data);req.once('end',end);req.once('error',error);signal.addEventListener('abort',aborted,{once:true});
});}
