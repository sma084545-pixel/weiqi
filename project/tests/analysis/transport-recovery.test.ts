import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {makeAiMoveRequest,type AiDifficulty,type AiMoveRequest,EXTREME_MODEL} from '../../src/core/analysis/ai-contract';
import {makeReviewRequest,type ReviewAnalysisRequest} from '../../src/core/analysis/contract';
import {scheduledAiMove} from '../../src/features/ai-game/client';
import {emptyAiMatch,startAiGame} from '../../src/features/ai-game/model';
import {playAt,resignGame} from '../../src/features/full-game/model';
import {scheduledReview} from '../../src/features/katago-review/client';
import type {GameState} from '../../src/core/content.generated';

// All responses below are synthetic API fixtures. No engine or network is needed.
const origin='https://analysis.example';
const engine={name:'KataGo',backend:'Eigen CPU',model:'g170-b6c96-s175395328-d26788732',version:'1.18.1',maxVisits:24};
function game(order:number[]=[]){
  let result=startAiGame(emptyAiMatch());
  for(const i of order){
    if(!result.ok)throw Error('fixture setup');
    result=playAt(result.value,{row:i,col:i});
  }
  if(!result.ok)throw Error('fixture move');
  return result.value.game!;
}
const json=(data:unknown,status=200,delay?:string)=>new Response(JSON.stringify(data),
  {status,headers:delay?{'Retry-After':delay}:{}});
const reply=(init?:RequestInit)=>{
  const q:AiMoveRequest=JSON.parse(String(init?.body));
  return json({schemaVersion:1,requestId:'unit-test',positionId:q.positionId,aiColor:q.aiColor,difficulty:q.difficulty,
    move:{type:'place',at:{row:0,col:0}},engine:q.difficulty==='extreme'?{...engine,model:EXTREME_MODEL.name}:engine,visits:24,elapsedMs:200});
};
function turn(fetcher:typeof fetch,opts:{game?:GameState;id?:string;origin?:string;level?:AiDifficulty;signal?:AbortSignal;status?:(s:string)=>void}={}){
  const board=opts.game??game();
  return scheduledAiMove(opts.origin??origin,makeAiMoveRequest(board,'W',opts.level??'standard',opts.id??'first'),board,
    opts.signal??new AbortController().signal,opts.status??(()=>{}),fetcher);
}
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date('2027-01-01T00:00:00Z'));});
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

describe('recoverable engine failures',()=>{
  it('respects Retry-After, shows remaining seconds, and retries the same request once',async()=>{
    const status=vi.fn(),post=vi.fn(async(_url,init)=>reply(init));
    post.mockResolvedValueOnce(json({error:{code:'RATE_LIMITED',message:'html'}},429,'6'));
    const job=turn(post,{status});
    await vi.advanceTimersByTimeAsync(0);
    expect(status.mock.lastCall?.[0]).toContain('6 秒后自动重试');
    await vi.advanceTimersByTimeAsync(5_999);
    expect(post).toHaveBeenCalledTimes(1);
    expect(status.mock.lastCall?.[0]).toContain('1 秒后自动重试');
    await vi.advanceTimersByTimeAsync(1);
    expect((await job).positionId).toBe('first');
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1][1].body).toBe(post.mock.calls[0][1].body);
    expect(status.mock.calls.flat().join()).not.toContain('html');
  });
  it('honors a date-valued header, even after cancelling and manually starting another position',async()=>{
    const post=vi.fn(async(_url,init)=>reply(init)),controller=new AbortController();
    post.mockResolvedValueOnce(json({error:{code:'BUSY'}},503,'Fri, 01 Jan 2027 00:00:10 GMT'));
    const first=turn(post,{signal:controller.signal}).catch(e=>e);
    await vi.advanceTimersByTimeAsync(2_000);
    controller.abort();
    expect((await first).name).toBe('AbortError');
    const next=turn(post,{id:'second',level:'challenge'});
    await vi.advanceTimersByTimeAsync(7_999);
    expect(post).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await next).positionId).toBe('second');
    expect(post).toHaveBeenCalledTimes(2);
  });
  it('recovers from a blocked preflight and an HTML gateway error, then stops after two retries',async()=>{
    const post=vi.fn(async()=>new Response('<html>unavailable</html>',{status:503}));
    post.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const job=turn(post).catch(e=>e);
    await vi.advanceTimersByTimeAsync(5_999);
    expect(post).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(42_000);
    expect(post).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(150_000);
    expect((await job).code).toBe('NETWORK');
    expect(post).toHaveBeenCalledTimes(3);
  });
  it('waits for a cold host, then accepts a valid reply on the last attempt without polling',async()=>{
    const post=vi.fn(async(_url,init)=>reply(init));
    post.mockRejectedValueOnce(new TypeError('OPTIONS')).mockRejectedValueOnce(new TypeError('OPTIONS'));
    const job=turn(post);
    await vi.advanceTimersByTimeAsync(47_999);
    expect(post).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect((await job).positionId).toBe('first');
    expect(post).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(900_000);
    expect(post).toHaveBeenCalledTimes(3);
  });
  it('allows manual recovery after a cancelled network delay without bypassing server hints',async()=>{
    const post=vi.fn(async(_url,init)=>reply(init)),controller=new AbortController();
    post.mockRejectedValueOnce(new TypeError('OPTIONS'));
    const job=turn(post,{signal:controller.signal}).catch(e=>e);
    await vi.advanceTimersByTimeAsync(500);
    controller.abort();
    expect((await job).name).toBe('AbortError');
    expect((await turn(post)).positionId).toBe('first');
    expect(post).toHaveBeenCalledTimes(2);
  });
  it('can recover a local loopback engine even when there is no internet connection',async()=>{
    vi.stubGlobal('navigator',{onLine:false});
    const post=vi.fn(async(_url,init)=>reply(init));
    post.mockResolvedValueOnce(json({error:{code:'NOT_READY'}},503,'2'));
    const job=turn(post,{origin:'http://127.0.0.1:4281'});
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await job).move.type).toBe('place');
    expect(post).toHaveBeenCalledTimes(2);
  });
  it('accepts an HTML HTTP 429 without echoing an untrusted page',async()=>{
    const post=vi.fn(async(_url,init)=>reply(init)),status=vi.fn();
    post.mockResolvedValueOnce(new Response('<html>unsafe</html>',{status:429}));
    const job=turn(post,{status});
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await job).move.type).toBe('place');
    expect(status.mock.calls.flat().join()).not.toContain('unsafe');
  });
  it.each([
    [400,'INVALID_REQUEST','2'],[403,'ORIGIN_DENIED','30'],[409,'MODEL_UNAVAILABLE','1'],
    [503,'TIMEOUT','1'],[429,'BUSY',undefined],[429,'RATE_LIMITED','120'],
  ] as const)('does not retry non-recoverable responses %s %s %s',async(status,code,wait)=>{
    const post=vi.fn(async()=>json({error:{code}},status,wait));
    const job=turn(post).catch(e=>e);
    await vi.advanceTimersByTimeAsync(180_000);
    expect((await job).code).toBe(code);
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('never retries while offline or when cancelled during the countdown',async()=>{
    const post=vi.fn(async()=>{throw new TypeError('Offline');});
    vi.stubGlobal('navigator',{onLine:false});
    await expect(turn(post)).rejects.toMatchObject({code:'NETWORK'});
    vi.stubGlobal('navigator',{onLine:true});
    const controller=new AbortController();
    const job=turn(post,{signal:controller.signal}).catch(e=>e);
    await vi.advanceTimersByTimeAsync(500);
    controller.abort();
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await job).name).toBe('AbortError');
    expect(post).toHaveBeenCalledTimes(2);
  });
  it('counts waiting time against the original timeout budget',async()=>{
    const post=vi.fn(async(_url,init)=>new Promise<Response>((_,reject)=>{
      init.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));
    }));
    post.mockResolvedValueOnce(json({error:{code:'RATE_LIMITED'}},429,'60'));
    const job=turn(post).catch(e=>e);
    await vi.advanceTimersByTimeAsync(100_001);
    expect((await job).code).toBe('TIMEOUT');
    expect(post).toHaveBeenCalledTimes(2);
  });
});

describe('bounded reuse of verified model results',()=>{
  it('shares a pending computation without linking cancellation between subscribers',async()=>{
    let done!:()=>void,signal!:AbortSignal;
    const post=vi.fn(async(_url,init)=>new Promise<Response>(resolve=>{
      signal=init.signal;done=()=>resolve(reply(init));
    }));
    const c=new AbortController();
    const first=turn(post,{signal:c.signal}).catch(e=>e);
    const second=turn(post,{id:'second'});
    await vi.advanceTimersByTimeAsync(0);
    c.abort();
    expect((await first).name).toBe('AbortError');
    expect(signal.aborted).toBe(false);
    done();
    expect((await second).positionId).toBe('second');
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('drops late responses after all listeners leave and never stores them',async()=>{
    let done!:()=>void,signal!:AbortSignal;
    const post=vi.fn(async(_url,init)=>reply(init));
    post.mockImplementationOnce(async(_url,init)=>new Promise<Response>(resolve=>{
      signal=init.signal;done=()=>resolve(reply(init));
    }));
    const controller=new AbortController();
    const first=turn(post,{signal:controller.signal}).catch(e=>e);
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();done();
    expect((await first).name).toBe('AbortError');
    expect(signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(10);
    expect((await turn(post)).requestId).toBe('unit-test');
    expect(post).toHaveBeenCalledTimes(2);
  });
  it('reuses a response only for the same history, engine, origin and difficulty, and expires it',async()=>{
    const post=vi.fn(async(_url,init)=>reply(init));
    const a=game([1,2,3,4]),b=game([3,2,1,4]);
    expect(a.board).toEqual(b.board);
    const first=await turn(post,{game:a});
    const again=await turn(post,{game:a,id:'again'});
    expect(again).toMatchObject({positionId:'again',requestId:'cached-unit-test',move:first.move});
    expect(post).toHaveBeenCalledTimes(1);
    await turn(post,{game:a,level:'challenge'});
    await turn(post,{game:a,level:'extreme'});
    await turn(post,{game:a,origin:'https://alternate.example'});
    await turn(post,{game:b});
    await vi.advanceTimersByTimeAsync(180_001);
    await turn(post,{game:a});
    expect(post).toHaveBeenCalledTimes(6);
  });
  it('does not reuse random play, unrecognized models or mismatched replies',async()=>{
    const post=vi.fn(async(_url,init)=>reply(init));
    await turn(post,{level:'relaxed'});await turn(post,{level:'relaxed'});
    post.mockResolvedValueOnce(json({positionId:'old'}));
    await expect(turn(post)).rejects.toMatchObject({code:'INVALID_RESPONSE'});
    post.mockImplementationOnce(async(_url,init)=>json({...await reply(init).json(),engine:{...engine,model:'custom'}}));
    await turn(post);await turn(post);
    expect(post).toHaveBeenCalledTimes(5);
  });
  it('retries startup for analysis, coalesces duplicates and allows explicit reanalysis',async()=>{
    const start=startAiGame(emptyAiMatch());if(!start.ok)throw Error();
    const end=resignGame(start.value);if(!end.ok)throw Error();
    const review=end.value.game!;
    const post=vi.fn(async(_url,init)=>{
      const q:ReviewAnalysisRequest=JSON.parse(init.body);
      return json({schemaVersion:1,requestId:'review',positionId:q.positionId,perspective:'B',toPlay:'B',
        blackWinrate:.5,blackScoreLead:0,visits:10,elapsedMs:456,engine,candidates:[]});
    });
    post.mockResolvedValueOnce(json({error:{code:'NOT_READY'}},503,'4'));
    const analyze=(id:string,refresh=false,model?:string)=>scheduledReview(origin,makeReviewRequest(review,0,id),
      'B',new AbortController().signal,()=>{},model,refresh,post);
    const first=analyze('review-a'),second=analyze('review-b');
    await vi.advanceTimersByTimeAsync(4000);
    expect((await first).positionId).toBe('review-a');
    expect((await second).positionId).toBe('review-b');
    expect((await analyze('third')).requestId).toBe('cached-review');
    expect((await analyze('fourth',true)).requestId).toBe('review');
    await expect(analyze('extreme',false,EXTREME_MODEL.name)).rejects.toMatchObject({code:'INVALID_RESPONSE'});
    expect(post).toHaveBeenCalledTimes(4);
  });
});
