import {validLessonRecords} from '../advanced-courses/progress';
import type {StoragePort} from '../../core/persistence';
import {browserStoragePort} from '../../core/unified-persistence';
import type {LearningProgress,ProgressResult,StageId,StageMark} from './types';

export const LEARNING_PROGRESS_KEY='go-club:learning-progress:v1';

export const emptyLearningProgress=():LearningProgress=>({
  schemaVersion:1,id:'LOCAL-LEARNING-PROGRESS',revision:1,rulesetId:'GO-CLUB-AREA-1',visitedModuleIds:[],stageMarks:{},recentModuleId:null,
});

function validProgress(value:unknown):value is LearningProgress{
  if(!value||typeof value!=='object')return false;
  const item=value as Partial<LearningProgress>;
  if(item.schemaVersion!==1||item.id!=='LOCAL-LEARNING-PROGRESS'||item.rulesetId!=='GO-CLUB-AREA-1'||typeof item.revision!=='number')return false;
  if(!Array.isArray(item.visitedModuleIds)||!item.visitedModuleIds.every(id=>typeof id==='string'))return false;
  if(item.recentModuleId!==null&&typeof item.recentModuleId!=='string')return false;
  if(!item.stageMarks||typeof item.stageMarks!=='object'||Array.isArray(item.stageMarks))return false;
  if(item.advancedLessons!==undefined&&!validLessonRecords(item.advancedLessons))return false;
  return Object.entries(item.stageMarks).every(([id,mark])=>/^STAGE-(0[1-9]|[12][0-9]|30)$/.test(id)&&(mark==='learned'||mark==='practice'));
}

// 0.30 accepts only STAGE-01…12 inside stageMarks, but carries unrecognized
// top-level fields forward on save. Keep a single UI map and split only on disk.
// The backup service copies the entire value, so both maps stay in one record.
const extendedId=/^STAGE-(1[3-9]|2[0-9]|30)$/;
type StoredProgress=LearningProgress & {extendedStageMarks?:LearningProgress['stageMarks']};

function unpackProgress(raw:string):LearningProgress|null{
  let parsed:unknown;
  try{parsed=JSON.parse(raw);}catch{return null;}
  if(!validProgress(parsed))return null;
  const {extendedStageMarks,...base}=parsed as StoredProgress;
  // Accept earlier trial builds that included 13–30 directly. The next save
  // will normalize them without silently picking between conflicting values.
  if(extendedStageMarks===undefined)return base;
  if(!extendedStageMarks||typeof extendedStageMarks!=='object'||Array.isArray(extendedStageMarks))return null;
  for(const [id,mark] of Object.entries(extendedStageMarks)){
    if(!extendedId.test(id)||(mark!=='learned'&&mark!=='practice'))return null;
    const existing=base.stageMarks[id as StageId];
    if(existing!==undefined&&existing!==mark)return null;
  }
  return {...base,stageMarks:{...base.stageMarks,...extendedStageMarks}};
}

function packProgress(progress:LearningProgress):StoredProgress{
  const stageMarks={...progress.stageMarks};
  const extendedStageMarks:LearningProgress['stageMarks']={};
  for(const id of Object.keys(stageMarks) as StageId[]){
    if(!extendedId.test(id))continue;
    extendedStageMarks[id]=stageMarks[id];
    delete stageMarks[id];
  }
  const stored:StoredProgress={...progress,stageMarks};
  if(Object.keys(extendedStageMarks).length)stored.extendedStageMarks=extendedStageMarks;
  else delete stored.extendedStageMarks;
  return stored;
}

const storageFailure=(fallback:LearningProgress):ProgressResult<LearningProgress>=>({ok:false,issue:{code:'STORAGE_UNAVAILABLE',message:'本机学习记录暂时无法读取或保存；你仍可继续浏览。'},fallback});
const invalidFailure=(fallback:LearningProgress):ProgressResult<LearningProgress>=>({ok:false,issue:{code:'INVALID_PROGRESS',message:'本机学习记录格式无法识别；内容资料没有被删除，可清除记录后重新开始。'},fallback});

export function createLearningProgressStore(port:StoragePort){
  // A tracked visit follows loading automatically. Do not let its empty
  // fallback overwrite an unreadable original before the user can recover it.
  let invalidOriginal=false;
  return {
    load():ProgressResult<LearningProgress>{
      const fallback=emptyLearningProgress();
      try{
        const raw=port.getItem(LEARNING_PROGRESS_KEY);
        const value=raw===null?fallback:unpackProgress(raw);
        invalidOriginal=value===null;
        return value?{ok:true,value}:invalidFailure(fallback);
      }catch{return storageFailure(fallback);}
    },
    save(progress:LearningProgress):ProgressResult<LearningProgress>{
      const fallback=emptyLearningProgress();
      if(invalidOriginal||!validProgress(progress))return invalidFailure(fallback);
      try{port.setItem(LEARNING_PROGRESS_KEY,JSON.stringify(packProgress(progress)));return {ok:true,value:progress};}catch{return storageFailure(progress);}
    },
    clear():ProgressResult<LearningProgress>{
      const fallback=emptyLearningProgress();
      try{port.removeItem(LEARNING_PROGRESS_KEY);invalidOriginal=false;return {ok:true,value:fallback};}catch{return storageFailure(fallback);}
    },
  };
}

export function browserLearningProgressStore(){return createLearningProgressStore(browserStoragePort());}

export function recordVisit(progress:LearningProgress,moduleId:string):LearningProgress{
  const visited=progress.visitedModuleIds.includes(moduleId)?progress.visitedModuleIds:[...progress.visitedModuleIds,moduleId];
  if(visited===progress.visitedModuleIds&&progress.recentModuleId===moduleId)return progress;
  return {...progress,revision:progress.revision+1,visitedModuleIds:visited,recentModuleId:moduleId};
}

export function setStageMark(progress:LearningProgress,stageId:StageId,mark:StageMark|null):LearningProgress{
  const stageMarks={...progress.stageMarks};
  if(mark===null)delete stageMarks[stageId];else stageMarks[stageId]=mark;
  return {...progress,revision:progress.revision+1,stageMarks};
}
