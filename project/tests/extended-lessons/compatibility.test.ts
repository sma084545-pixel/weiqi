import {describe,expect,it} from 'vitest';
import {recordForValue,validateLocalBackup,type LocalBackup} from '../../src/core/unified-persistence';
import {emptyLessonProgress} from '../../src/features/advanced-courses/progress';
import {createLearningProgressStore,emptyLearningProgress,LEARNING_PROGRESS_KEY,recordVisit,setStageMark} from '../../src/features/learning-hub/progress';
import type {LearningProgress,StageId} from '../../src/features/learning-hub/types';

function fixture(seed?:unknown) {
  let raw=seed===undefined?null:JSON.stringify(seed);
  const port={
    getItem:()=>raw,
    setItem:(key:string,value:string)=>{expect(key).toBe(LEARNING_PROGRESS_KEY);raw=value;},
    removeItem:()=>{raw=null;},
  };
  const store=createLearningProgressStore(port);
  const read=()=>{
    const result=store.load();
    if(!result.ok)throw new Error(result.issue.message);
    return result.value;
  };
  return {store,read,raw:()=>raw,document:()=>JSON.parse(raw!)};
}

const legacy:LearningProgress={
  ...setStageMark(emptyLearningProgress(),'STAGE-03','practice'),
  advancedLessons:{'STAGE-07@1':{...emptyLessonProgress(1),selfMark:'learned',selfMarkRevision:1}},
};

describe('0.30 learning progress interoperability',()=>{
  it('keeps all eighteen new marks outside the subset checked by a 0.30 client',()=>{
    const p=fixture(legacy);
    let next=recordVisit(p.read(),'stage-30-guide');
    for(let n=13;n<=30;n++)next=setStageMark(next,('STAGE-'+n) as StageId,n%2?'practice':'learned');
    expect(p.store.save(next).ok).toBe(true);
    const doc=p.document();
    // Exact legacy id restriction. 0.30 ignores other top-level fields, and
    // spreads them unchanged into the next visit/mark write.
    expect(Object.keys(doc.stageMarks).every(id=>/^STAGE-(0[1-9]|1[0-2])$/.test(id))).toBe(true);
    expect(doc.stageMarks).toEqual(legacy.stageMarks);
    expect(Object.keys(doc.extendedStageMarks)).toHaveLength(18);
    expect(doc.advancedLessons).toEqual(legacy.advancedLessons);
    expect(p.read()).toEqual(next);
    const oldEdit={...doc,revision:doc.revision+1,stageMarks:{...doc.stageMarks,'STAGE-06':'learned'}};
    expect(fixture(oldEdit).read().stageMarks).toEqual({...next.stageMarks,'STAGE-06':'learned'});
  });

  it('can normalize pre-release inline marks on the next write and remove the last optional mark',()=>{
    const early=setStageMark(legacy,'STAGE-13','learned');
    const p=fixture(early);
    expect(p.read()).toEqual(early);
    expect(p.document()).toEqual(early);
    expect(p.store.save(recordVisit(p.read(),'stage-13-guide')).ok).toBe(true);
    expect(p.document().stageMarks).toEqual(legacy.stageMarks);
    expect(p.document().extendedStageMarks).toEqual({'STAGE-13':'learned'});
    expect(p.store.save(setStageMark(p.read(),'STAGE-13',null)).ok).toBe(true);
    expect(p.document()).not.toHaveProperty('extendedStageMarks');
    expect(p.read().stageMarks).toEqual(legacy.stageMarks);
  });

  it('round-trips the same single v1 record in a complete backup',()=>{
    const p=fixture();
    const progress=setStageMark(setStageMark(legacy,'STAGE-20','practice'),'STAGE-30','learned');
    p.store.save(progress);
    const record=recordForValue(LEARNING_PROGRESS_KEY,p.raw()!);
    expect(record).toMatchObject({namespace:'progress',contentId:progress.id,contentRevision:progress.revision});
    const backup:LocalBackup={schemaVersion:1,id:'LOCAL-BACKUP-COURSES',revision:1,rulesetId:'GO-CLUB-AREA-1',kind:'LocalBackup',appVersion:'0.31.0',storageSchemaVersion:1,createdAt:'2027-01-01T00:00:00.000Z',records:[record]};
    const result=validateLocalBackup(JSON.parse(JSON.stringify(backup)));
    if(!result.ok)throw Error(result.message);
    expect(fixture(JSON.parse(result.backup.records[0].value)).read()).toEqual(progress);
    expect(p.store.clear().ok).toBe(true);
    expect(p.raw()).toBeNull();
  });

  it('prevents a tracked visit from overwriting malformed or conflicting marks after load failed',()=>{
    for(const invalid of [null,[],{'STAGE-12':'practice'},{'STAGE-31':'learned'},{'STAGE-13':'other'},{'STAGE-13':'learned'}]) {
      const seed={...setStageMark(legacy,'STAGE-13','practice'),extendedStageMarks:invalid};
      const p=fixture(seed);
      const failed=p.store.load();
      if(failed.ok)throw Error('unexpected success');
      expect(failed.issue.code).toBe('INVALID_PROGRESS');
      expect(p.store.save(recordVisit(failed.fallback,'stage-13-guide')).ok).toBe(false);
      expect(p.document()).toEqual(seed);
      p.store.clear();
      expect(p.store.save(legacy).ok).toBe(true);
    }
  });
});
