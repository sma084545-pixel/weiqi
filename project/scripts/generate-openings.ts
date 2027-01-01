// Run with node --import tsx scripts/generate-openings.ts <directory containing pinned binaries> <outputDir>
import {join,resolve} from 'node:path';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {KataGoEngine} from '../server/analysis/engine';
import {prepareAiMove,selectAiMove} from '../server/analysis/ai';
import {verifyPinnedModel} from '../server/analysis/model-integrity';
import {canonical} from '../src/core/analysis/opening-symmetry';
import {AI_DIFFICULTIES} from '../src/core/analysis/ai-contract';

const [dir,out]=process.argv.slice(2);
assert(dir&&out);
const manifest=JSON.parse(readFileSync('analysis-engine/engine-manifest.json','utf8'));
async function build(kind:'standard'|'extreme'){
  const strong=kind==='extreme';
  const model=strong?JSON.parse(readFileSync('analysis-engine/extreme-manifest.json','utf8')).model:manifest.model;
  const weights=resolve(dir,kind+'.bin.gz');
  await verifyPinnedModel(weights,model.sha256);
  const engine=new KataGoEngine({executable:resolve(dir,'katago'),args:['analysis','-config',resolve('analysis-engine',strong?'analysis-extreme.cfg':'analysis.cfg'),'-model',weights,'-quit-without-waiting'],version:manifest.engine.version,model:model.name,internalModelName:model.internalName,maxVisits:64,maxQueue:1,timeoutMs:30000,startupTimeoutMs:20000});
  const rows:Record<string,number[]>={};
  const file=join(out,kind+'.json');
  function save(){writeFileSync(file+'.tmp',JSON.stringify({model:model.name,sha256:model.sha256,version:manifest.engine.version,rows})+'\n');renameSync(file+'.tmp',file);}
  try{
    engine.start();
    for(let i=0;i<240&&!engine.health().ready;i++)await sleep(100);
    assert(engine.health().ready);
    for(const komi of [0,7.5,6.5])for(const size of [9,5,13,19])for(const level of (strong?['extreme']:['standard','challenge']) as ('standard'|'challenge'|'extreme')[]){
      const prefix=[level,komi,size,''].join('/');
      async function query(points:number[]){
        const key=canonical(points,size).key;
        const id=prefix+key;
        if(rows[id])return rows[id][0];
        const events=key?key.split('.').map(Number).map((p,i)=>({type:'place',color:i%2?'W':'B',at:{row:Math.floor(p/size),col:p%size}})):[];
        const setup={schemaVersion:1,id:'BOOK-SETUP',revision:1,rulesetId:'GO-CLUB-AREA-1',kind:'Position',size,toPlay:'B',historyPolicy:'fresh-setup',history:null,stones:[]};
        const {request,prepared}=prepareAiMove({schemaVersion:1,positionId:'book-'+Object.keys(rows).length,difficulty:level,aiColor:events.length%2?'W':'B',game:{setup,komi,events}});
        const reply=selectAiMove(await engine.analyze(prepared),request);
        const p=reply.move.type==='pass'?-1:reply.move.at.row*size+reply.move.at.col;
        assert(reply.engine.model===model.name&&reply.visits>0&&reply.engine.maxVisits===AI_DIFFICULTIES[level].visits);
        rows[id]=[p,reply.visits];
        return p;
      }
      const first=await query([]);
      if(komi===0||(!strong&&size===9)){
        for(let p=0;p<size*size;p++)await query([p]);
        if(first>=0&&(size===9||size===5))for(let p=0;p<size*size;p++)if(p!==first)await query([first,p]);
      }
      save();console.log(new Date().toISOString(),kind,level,size,komi,Object.keys(rows).length);
    }
  }finally{await engine.stop();}
}
await Promise.all([build('standard'),build('extreme')]);
