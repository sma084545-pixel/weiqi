import {ContrastLab} from './ContrastLab';
import {LessonOpener} from './TeachingPrompts';
import {useEffect,useRef,useState} from 'react';
import {Board} from '../../components/Board';
import {boardFromPosition} from '../../core/coordinates';
import {advancedScenes,sceneById} from './data';
import {currentSceneAttempt,practiceReadiness,visitLessonPage} from './progress';
import {GuidedExample} from './GuidedExample';
import {SceneExercise} from './SceneExercise';
import {GuidedGame} from './GuidedGame';
import type {CourseLesson,CourseScene,LessonProgress,LearningTier} from './types';
import './AdvancedLesson.css';
const tiers:LearningTier[]=['Practice','Challenge','Mastery'];
const skillLabels=['判断棋形','寻找手筋','计算对杀','判断强弱','选择大场','完成13路布局'];
function ConceptBoard({scene}:{scene:CourseScene}){
 const [sample,setSample]=useState(0);const illustration=scene.illustrations?.[sample];
 const position=illustration?.position??scene.position;
 return <div className="adv-concept-board">{scene.illustrations&&<div className="adv-sample-tabs" role="group" aria-label="切换棋形示意">{scene.illustrations.map((s,i)=><button type="button" key={s.id} aria-pressed={sample===i} onClick={()=>setSample(i)}>{s.title}</button>)}</div>}<Board size={position.size} board={boardFromPosition(position)} label={illustration?.title??scene.title} mode="readonly" selected={null} onSelect={()=>{}} zoom={.85} markers={illustration?[]:scene.targets.map((t,i)=>({markerId:`t-${i}`,kind:'target',at:t.at,label:t.label}))}/>{illustration&&<p>{illustration.text}</p>}</div>;
}
export function AdvancedLesson({lesson,progress,onUpdate,mark,onMark,projector=false}:{lesson:CourseLesson;progress:LessonProgress;onUpdate:(update:(p:LessonProgress)=>LessonProgress)=>void;mark?:'learned'|'practice';onMark:(m:'learned'|'practice'|null)=>void;projector?:boolean}){
 const pages=[{id:'intro',label:'情境导入'},...lesson.concepts.map(c=>({id:`concept:${c.id}`,label:c.title})),...lesson.guidedSceneIds.map((id,i)=>({id:`guided:${id}`,label:`Guided Example ${i+1}`})),{id:'practice',label:'Try It Yourself'},...(lesson.number===12?[{id:'game',label:'13路综合实战'}]:[]),{id:'summary',label:'Lesson Summary'}];
 const [page,setPage]=useState(()=>pages.some(p=>p.id===progress.lastPage)?progress.lastPage:'intro');
 const [selected,setSelected]=useState(()=>lesson.sceneIds.includes(progress.lastSceneId??'')?progress.lastSceneId!:lesson.sceneIds[0]);
 const index=pages.findIndex(p=>p.id===page),heading=useRef<HTMLHeadingElement>(null),lastPage=useRef(page);
 useEffect(()=>{onUpdate(p=>visitLessonPage(p,page));if(lastPage.current!==page)heading.current?.focus({preventScroll:true});lastPage.current=page;},[lesson.id,page]);
 const scene=sceneById(selected),intro=sceneById(lesson.introSceneId),concept=lesson.concepts.find(c=>`concept:${c.id}`===page),guided=page.startsWith('guided:')?sceneById(page.slice(7)):undefined;
 const practice=practiceReadiness(lesson,advancedScenes,progress),visited=pages.filter(p=>progress.visitedPages.includes(p.id)).length;
 const record=(value:Parameters<typeof import('./progress').saveSceneAttempt>[2]|undefined)=>{if(!scene)return;onUpdate(p=>{const attempts={...p.attempts};if(value)attempts[scene.id]=value;else delete attempts[scene.id];return {...p,attempts};});};
 return <article className="advanced-lesson" data-lesson-number={lesson.number}>
  <section className="page-intro"><p><a href="#/route">← 返回学习路线</a></p><p className="adv-kicker">进阶篇 · {lesson.number} / 12 · {lesson.english}</p><h1>{lesson.title}</h1><p>{lesson.goal}</p><div className="adv-course-progress"><label htmlFor="adv-course-progress">本设备已浏览 {visited} / {pages.length} 个环节</label><progress id="adv-course-progress" value={visited} max={pages.length}/><span>{mark==='learned'?'已完成（你自己标记）':mark==='practice'?'还想练习':'学习中'} · 可自由跳转</span></div></section>
  <nav className="adv-lesson-nav" aria-label="本课环节">{pages.map((p,i)=><button type="button" key={p.id} aria-current={page===p.id?'step':undefined} onClick={()=>setPage(p.id)}><span>{progress.visitedPages.includes(p.id)?'●':'○'}</span>{i+1}. {p.label}</button>)}</nav>
  <section className="adv-lesson-body"><div className="adv-page-heading"><span>{index+1} / {pages.length}</span><h2 ref={heading} tabIndex={-1}>{pages[index]?.label}</h2></div>
   {page==='intro'&&intro&&<div className="adv-intro"><div><p className="adv-question">{lesson.question}</p><LessonOpener number={lesson.number}/><p className="adv-small-note">学习顺序是建议，不是加入对弈的资格。所有棋盘均保留真实边界。</p></div><div className="adv-board-panel"><Board size={intro.position.size} board={boardFromPosition(intro.position)} label={`${lesson.title}情境导入`} mode="readonly" selected={null} onSelect={()=>{}} markers={intro.targets.map((t,i)=>({markerId:`intro-${i}`,kind:'target',at:t.at,label:t.label}))} zoom={.85}/></div></div>}
   {concept&&<div className="adv-concept"><div><p className="adv-question">{concept.text}</p><p className="adv-takeaway">{concept.takeaway}</p><ul className="adv-conditions">{sceneById(concept.sceneId)?.conditions.map((c,i)=><li key={i}>{c}</li>)}</ul></div>{sceneById(concept.sceneId)&&<ConceptBoard key={concept.id} scene={sceneById(concept.sceneId)!}/>}</div>}
   {guided&&<><p>先猜下一手，再用“下一步”核对。也可播放、暂停或用滑动条回看；演示不改真实对局。</p><GuidedExample key={guided.id} scene={guided} projector={projector}/></>}
   {page==='practice'&&<><p>基础、挑战、综合都能直接选。评价针对题目给定目标；未覆盖的合法手不直接判错。</p><div className="adv-practice-picker">{tiers.map(tier=><section key={tier}><h3>{tier}{tier==='Practice'?' · 基础':tier==='Challenge'?' · 比较':' · 综合'}</h3><div>{lesson.sceneIds.map(id=>sceneById(id)).filter((s):s is CourseScene=>!!s&&s.tier===tier).map(s=><button type="button" key={s.id} data-scene-nav={s.id} aria-pressed={selected===s.id} onClick={()=>{setSelected(s.id);onUpdate(p=>({...p,lastSceneId:s.id}));}}>{s.title}{currentSceneAttempt(progress,s)&&<small>{currentSceneAttempt(progress,s)?.verdict==='success'?'已验证目标':currentSceneAttempt(progress,s)?.verdict==='suboptimal'?'已比较':'已尝试'}</small>}</button>)}</div></section>)}</div>{scene?<SceneExercise key={`${scene.id}@${scene.revision}`} scene={scene} attempt={currentSceneAttempt(progress,scene)} onRecord={record} projector={projector}/>:<p role="alert">当前题目未找到，请选择其他练习或返回路线。</p>}</>}
   {page==='game'&&<GuidedGame projector={projector} onFinished={()=>onUpdate(p=>p.guidedGameFinished?p:{...p,guidedGameFinished:true})}/>}
   {page==='summary'&&<div className="adv-summary"><ContrastLab number={lesson.number} projector={projector}/><h3>本课带走的观察方法</h3><ul>{lesson.summary.map(s=><li key={s}>{s}</li>)}</ul><p>本设备基础练习已达目标或完成比较：{practice.completed} / {practice.total}。{practice.recommended?'可以考虑给自己标记“我会了”，也可继续练习。':'可以继续基础练习；这不会锁住下一课。'}挑战与综合练习不强制。</p><div className="adv-self-mark"><button type="button" aria-pressed={mark==='learned'} onClick={()=>onMark(mark==='learned'?null:'learned')}>我会了</button><button type="button" aria-pressed={mark==='practice'} onClick={()=>onMark(mark==='practice'?null:'practice')}>还想练习</button></div>{lesson.number<12?<a className="primary-link" href={`#/route/STAGE-${String(lesson.number+1).padStart(2,'0')}`}>按兴趣进入第{lesson.number+1}课 →</a>:<section className="adv-next-stage"><h3>从“会下棋”进入“会判断”</h3><p>这是本阶段的学习方向，不是棋力评级。选择你自己愿意认领或继续练习的观察方法：</p><div className="adv-skill-checks">{skillLabels.map(skill=><label key={skill}><input type="checkbox" checked={progress.reflectionSkills?.includes(skill)??false} onChange={e=>onUpdate(p=>({...p,reflectionSkills:e.target.checked?[...(p.reflectionSkills??[]),skill]:(p.reflectionSkills??[]).filter(s=>s!==skill)}))}/>{skill}</label>)}</div><p>{progress.guidedGameFinished?'本设备已完成过一盘13路引导实战，可回看或再来一盘。':'13路实战可随时开始，也可以先与伙伴下实体棋，不必强制完成。'}</p><h4>下一阶段 · 中级围棋</h4><a className="primary-link" href="#/route/STAGE-13">进入第 13 课 · 厚势与外势 →</a><p>厚势与外势、攻击获利、弃子、腾挪、侵消、打入、高级死活、官子、形势判断与19路。</p></section>}<p><a href="#/play/free">随时进入自由双人对弈 →</a></p></div>}
  </section>
  <nav className="adv-page-actions" aria-label="前后环节"><button type="button" disabled={index===0} onClick={()=>setPage(pages[index-1].id)}>← 上一环节</button><a href="#/route">返回学习路线</a><button type="button" disabled={index===pages.length-1} onClick={()=>setPage(pages[index+1].id)}>下一环节 →</button></nav>
 </article>;
}
