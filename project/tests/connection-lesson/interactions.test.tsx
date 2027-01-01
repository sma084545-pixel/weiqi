// @vitest-environment jsdom
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {ConnectionLesson} from '../../src/features/connection-lesson/ConnectionLesson';
import {FoundationNotes,foundations} from '../../src/features/connection-lesson/FoundationNotes';
import {connectionScenes} from '../../src/features/connection-lesson/scenes';
import {SceneExercise} from '../../src/features/advanced-courses/SceneExercise';
import {sceneById} from '../../src/features/advanced-courses/data';

(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;

let root:ReturnType<typeof createRoot>;
let host:HTMLDivElement;
beforeEach(()=>{
  host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(()=>{act(()=>root.unmount());host.remove();});
function byText(label:string){
  const el=[...host.querySelectorAll('button')].find(b=>b.textContent===label);
  if(!el)throw new Error('Missing button '+label);
  act(()=>el.click());
}
function at(row:number,col:number){
  const el=host.querySelector<HTMLButtonElement>('[data-row="'+row+'"][data-col="'+col+'"]')!;
  act(()=>el.click());
}
function switchIndex(i:number){
  const select=host.querySelector('select')!;
  act(()=>{select.value=String(i);select.dispatchEvent(new Event('change',{bubbles:true}));});
}

describe('Beginning lessons and chapter 4',()=>{
  it('explains every answer and clears previous reasoning on lesson change',()=>{
    for(let i=1;i<=6;i++){
      act(()=>root.render(<FoundationNotes number={i}/>));
      expect(host.querySelector('[role=status]')).toBeNull();
      const lesson=foundations[i];
      for(const question of lesson.checks)question.answers.forEach((label,j)=>{
        byText(label);
        expect(host.textContent).toContain(question.reasons[j]);
      });
    }
  });
  it('demonstrates all 15 positions, their counterexamples, legal retries and no clue leakage',()=>{
    act(()=>root.render(<ConnectionLesson/>));
    for(const [index,scene] of connectionScenes.entries()){
      switchIndex(index);
      expect(host.querySelector('[data-bridge]')?.getAttribute('data-bridge')).toBe(scene.id);
      expect(host.querySelector('.bridge-verdict')).toBeNull();
      expect(host.querySelector('.bridge-hints')).toBeNull();
      const point=scene.examples[0].moves[0];
      at(point.row,point.col);byText('落子并核对');
      expect(host.querySelector('[data-met="true"]')).not.toBeNull();
      byText('看另一种下法');
      for(let n=1;n<scene.examples[1].moves.length;n++)byText('下一步');
      expect(host.textContent).toContain(scene.examples[1].text);
      byText('回到我的试下');
      expect(host.querySelector('[data-met="true"]')).not.toBeNull();
      byText('重来并隐藏提示');
      expect(host.querySelector('.bridge-transfer')).toBeNull();
      byText('提示 1 · 看哪里');
      expect(host.textContent).toContain(scene.hints[0]);
    }
  });
  it('rejects occupied moves, allows a counter-attack, and separates sample lines from the trial history',()=>{
    act(()=>root.render(<ConnectionLesson projector/>));
    switchIndex(9);
    expect(host.querySelector('.display-projector')).not.toBeNull();
    at(1,1);byText('落子并核对');
    expect(host.querySelector('[role=alert]')?.textContent).toContain('已有棋子');
    expect(host.querySelector('.bridge-readout')).toBeNull();
    at(1,2);byText('落子并核对');
    expect(host.querySelector('[data-met=false]')).not.toBeNull();
    byText('选中应手 B3');byText('落子试下');
    expect(host.textContent).toContain('共 3 子');
    expect(host.querySelectorAll('[data-stone="B"]')).toHaveLength(0);
    byText('撤回一手');
    expect(host.querySelectorAll('[data-stone="B"]')).toHaveLength(3);
    byText('看达标示范');expect(host.textContent).toContain('下方比上方宽');
    byText('回到我的试下');
    expect(host.querySelector('[data-met=false]')).not.toBeNull();
    byText('下一图 →');
    expect(host.querySelector('[data-bridge="BRIDGE-11"]')).not.toBeNull();
    expect(host.querySelector('.bridge-readout')).toBeNull();
  });
  it('reveals teach-back after grading only, not for ungraded moves or a retry',()=>{
    const scene=sceneById('ADV-12-01')!,record=vi.fn();
    act(()=>root.render(<SceneExercise scene={scene} onRecord={record}/>));
    byText('提示 1：观察什么');
    expect(host.textContent).toContain(scene.hints[0]);
    expect(host.textContent).not.toContain(scene.hints[1]);
    expect(host.querySelector('.adv-teachback')).toBeNull();
    at(1,1);byText('验证本题');
    expect(host.querySelector('[data-verdict=unknown]')).not.toBeNull();
    expect(host.querySelector('.adv-teachback')).toBeNull();
    at(3,3);byText('验证本题');
    expect(host.querySelector('.adv-teachback')?.textContent).toContain('别的角');
    const summary=host.querySelector('summary')!;
    act(()=>summary.click());
    expect(host.querySelector('details')?.open).toBe(true);
    byText('隐藏答案并重试');
    expect(host.querySelector('.adv-teachback')).toBeNull();
    expect(host.textContent).not.toContain(scene.hints[0]);
  });
});
