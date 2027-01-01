import {afterEach,describe,expect,it,vi} from 'vitest';
import {fileURLToPath} from 'node:url';
import type {ReviewAnalysisResponse} from '../../src/core/analysis/contract';
import type {AiDifficulty} from '../../src/core/analysis/ai-contract';
import {prepareAiMove} from '../../server/analysis/ai';
import {KataGoEngine} from '../../server/analysis/engine';
import {searchQuota} from '../../server/analysis/limits';
import {ApiError,prepareAnalysis,type PreparedAnalysis} from '../../server/analysis/position';
import {Searches} from '../../server/analysis/searches';

function ai(id:string,komi=0,difficulty:AiDifficulty='standard') {
  const setup={schemaVersion:1,id:'DEV-POOL',revision:1,rulesetId:'GO-CLUB-AREA-1',kind:'Position',size:5,stones:[],toPlay:'B',historyPolicy:'fresh-setup',history:null};
  return prepareAiMove({schemaVersion:1,positionId:id,difficulty,aiColor:'B',game:{setup,komi,events:[]}}).prepared;
}
function review(id:string) {
  const req=ai(id).request;
  return prepareAnalysis({...req,game:{...req.game,events:[{type:'resign',color:'B'}]}});
}
function mockResult(p:PreparedAnalysis):ReviewAnalysisResponse {
  return {schemaVersion:1,requestId:'private-engine-id',positionId:p.request.positionId,perspective:'B',toPlay:p.state.toPlay,
    blackWinrate:0.5,blackScoreLead:0,visits:5,elapsedMs:30,
    engine:{name:'KataGo',version:'1.18.1',model:'test-model',backend:'Eigen CPU',maxVisits:Number(p.query.maxVisits)},
    candidates:[{order:0,move:{type:'pass'},visits:4,blackWinrate:0.5,blackScoreLead:0,pv:[{type:'pass'}]}]};
}

const instances:KataGoEngine[]=[];
const pools:Searches[]=[];
async function setup(useProcess=false,capacity=12) {
  const engine=new KataGoEngine({executable:process.execPath,args:[fileURLToPath(new URL('./process-fixture.mjs',import.meta.url))],version:'1.18.1',model:'test-model',maxVisits:64,maxQueue:1,timeoutMs:3000,startupTimeoutMs:3000});
  instances.push(engine);
  const compute=vi.spyOn(engine,'analyze');
  if(useProcess){
    engine.start();
    await vi.waitFor(()=>expect(engine.health().ready).toBe(true),{timeout:3200,interval:10});
  }else compute.mockImplementation(async(p,_signal,onStart)=>{onStart?.();return mockResult(p);});
  const pool=new Searches(engine,searchQuota(false,{aiRatePerMinute:capacity}));
  pools.push(pool);
  const run=(p:PreparedAnalysis,signal=new AbortController().signal,mode:AiDifficulty|'review'='standard',ip='one')=>pool.run(p,mode,ip,signal);
  return {engine,compute,run};
}
afterEach(async()=>{
  pools.splice(0).forEach(pool=>pool.clear());
  vi.useRealTimers();vi.restoreAllMocks();
  await Promise.all(instances.splice(0).map(e=>e.stop()));
});

describe('bounded shared KataGo searches',()=>{
  it('uses distinct playing and review time budgets without reducing the configured visit ceiling',()=>{
    for(const [mode,seconds,visits] of [['relaxed',3,8],['standard',5,24],['challenge',10,64],['extreme',8,64]] as const) {
      expect(ai('budget',0,mode).query).toMatchObject({maxVisits:visits,overrideSettings:{maxTime:seconds}});
    }
    expect(review('full').query.overrideSettings).toEqual({maxTime:15});
  });

  it('joins matching searches, preserves per-response identity, and reuses normalized results without spending quota',async()=>{
    const {run,compute}=await setup(false,1);
    const first=run(ai('first'));
    const joined=run(ai('second'),undefined,'standard','two');
    const [a,b]=await Promise.all([first,joined]);
    const c=await run(ai('third'));
    expect([a.source,b.source,c.source]).toEqual(['search','joined','cache']);
    expect([a.result.positionId,b.result.positionId,c.result.positionId]).toEqual(['first','second','third']);
    expect(new Set([a,b,c].map(x=>x.result.requestId)).size).toBe(3);
    expect(JSON.stringify(c)).not.toMatch(/first|second|private-engine-id/);
    expect(c.result).toMatchObject({visits:5,elapsedMs:30});
    expect(compute).toHaveBeenCalledTimes(1);
    await expect(run(ai('new',1))).rejects.toMatchObject({code:'RATE_LIMITED'});
    await expect(run(ai('new',1),undefined,'standard','two')).resolves.toMatchObject({source:'search'});
  });

  it('last cancellation terminates active work; another listener can continue after the owner cancels',async()=>{
    const {run,compute,engine}=await setup(true);
    const owner=new AbortController();
    const first=run(ai('one'),owner.signal);
    const second=run(ai('two'));
    owner.abort();
    await expect(first).rejects.toMatchObject({code:'CANCELLED'});
    expect(compute.mock.calls[0][1]?.aborted).toBe(false);
    await expect(second).resolves.toMatchObject({source:'joined',result:{positionId:'two'}});
    const alone=new AbortController();
    const third=run(ai('three',1),alone.signal);
    alone.abort();
    await expect(third).rejects.toMatchObject({code:'CANCELLED'});
    expect(compute.mock.calls[1][1]?.aborted).toBe(true);
    // Engine keeps the old slot until its final acknowledgement arrives.
    const restart=await run(ai('four',1));
    expect(restart.source).toBe('search');
    expect(compute).toHaveBeenCalledTimes(3);
    expect(engine.health()).toMatchObject({active:0,queued:0});
  });

  it('refunds queued cancellation and overflow and gives a search-specific busy delay',async()=>{
    const {run,engine}=await setup(true,3);
    const first=run(ai('first'));
    const queued=new AbortController();
    const second=run(ai('second',1),queued.signal);
    const busy=await run(ai('third',2)).catch(e=>e);
    expect(busy).toMatchObject({code:'BUSY',status:429});
    expect(busy.retryAfter).toBeGreaterThan(0);
    expect(busy.retryAfter).toBeLessThanOrEqual(5);
    queued.abort();
    await expect(second).rejects.toMatchObject({code:'CANCELLED'});
    expect(engine.health()).toMatchObject({active:1,queued:0});
    await Promise.all([first,run(ai('retry',2))]);
    await expect(run(ai('fourth',3))).resolves.toMatchObject({source:'search'});
    await expect(run(ai('fifth',4))).rejects.toMatchObject({code:'RATE_LIMITED'});
  });

  it('does not share across history, side, mode, komi, visit budget, or expired entries',async()=>{
    vi.useFakeTimers();
    const {run,compute}=await setup();
    const pos=ai('a');
    const passes=prepareAiMove({schemaVersion:1,positionId:'p',aiColor:'B',difficulty:'standard',
      game:{...pos.request.game,events:[{type:'pass',color:'B'},{type:'pass',color:'W'},{type:'resume',requestedBy:'B'}]}}).prepared;
    const white=prepareAiMove({schemaVersion:1,positionId:'w',aiColor:'W',difficulty:'standard',
      game:{...pos.request.game,setup:{...pos.request.game.setup,toPlay:'W'}}}).prepared;
    const small=ai('small');small.query.maxVisits=2;
    for(const p of [pos,passes,white,ai('komi',1),small])expect((await run(p)).source).toBe('search');
    expect((await run(ai('challenge',0,'challenge'),undefined,'challenge')).source).toBe('search');
    expect((await run(review('review'),undefined,'review')).source).toBe('search');
    expect((await run(ai('new-id'))).source).toBe('cache');
    vi.advanceTimersByTime(90_001);
    expect((await run(ai('expired'))).source).toBe('search');
    expect(compute).toHaveBeenCalledTimes(8);
  });

  it('never caches rejected or mismatched responses or starts an already-cancelled request',async()=>{
    const {run,compute}=await setup();
    const cancelled=new AbortController();cancelled.abort();
    await expect(run(ai('x'),cancelled.signal)).rejects.toMatchObject({code:'CANCELLED'});
    compute.mockRejectedValueOnce(new ApiError('ENGINE_FAILED',503,'simulated failure'));
    await expect(run(ai('x'))).rejects.toMatchObject({code:'ENGINE_FAILED'});
    compute.mockResolvedValueOnce(mockResult(ai('wrong-id')));
    await expect(run(ai('x'))).rejects.toMatchObject({code:'RESULT_MISMATCH'});
    await expect(run(ai('x'))).resolves.toMatchObject({source:'search'});
    expect(compute).toHaveBeenCalledTimes(3);
  });

  it('bounds both pending listeners and completed entries',async()=>{
    vi.useFakeTimers();
    const {run}=await setup();
    const requests=Array.from({length:16},(_,i)=>run(ai('x'+i)));
    await expect(run(ai('overflow'))).rejects.toMatchObject({code:'BUSY'});
    await Promise.all(requests);
    for(let n=1;n<=64;n++){vi.advanceTimersByTime(1350);await run(ai('fill',n),undefined,'standard','client'+n);}
    expect((await run(ai('recent',64))).source).toBe('cache');
    expect((await run(ai('first'))).source).toBe('search');
  });
});

describe('continuous search quota',()=>{
  it('uses exact time to refill, shares global capacity and keeps review separate from play',()=>{
    const q=searchQuota(false,{aiRatePerMinute:2,ratePerMinute:1,globalPerMinute:4});
    q.take('one',true,0);q.take('one',true,0);
    expect(()=>q.take('one',true,15_001)).toThrow('15 秒');
    q.take('one',false,15_001);
    q.take('two',true,15_001);q.take('two',true,15_001);
    expect(()=>q.take('three',true,27_500)).toThrow('3 秒');
    expect(()=>q.take('one',true,30_000)).not.toThrow();
    expect(()=>q.take('one',false,31_000)).toThrow('45 秒');
  });
});
