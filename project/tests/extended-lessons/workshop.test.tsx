// @vitest-environment jsdom
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {ExtendedLesson} from '../../src/features/extended-lessons/ExtendedLesson';
import {extendedLessons} from '../../src/features/extended-lessons/data';

(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let root: ReturnType<typeof createRoot>;
const mark = vi.fn();
const render = (n:number) => {
  if(!document.querySelector('#lesson')) {
    const host = document.createElement('main');
    host.id='lesson';document.body.append(host);
    root=createRoot(host);
  }
  act(()=>root.render(<ExtendedLesson number={n} onMark={mark}/>));
};
const body = (selector:string) => document.querySelector(selector)?.textContent??'';
const button = (text:string) => Array.from(document.querySelectorAll('button')).find(b=>b.textContent===text)!;
const click = (text:string) => act(()=>button(text).click());
const tap = (label:string) => act(()=>document.querySelector<HTMLButtonElement>('[role=gridcell][aria-label^="'+label+'，"]')!.click());
const diagram = (index:number) => act(()=>document.querySelectorAll<HTMLButtonElement>('.ext-pick button')[index].click());
const stone = (label:string) => document.querySelector('[role=gridcell][aria-label^="'+label+'，"]')?.getAttribute('data-stone');
afterEach(()=>{act(()=>root.unmount());document.body.replaceChildren();mark.mockReset()});

describe('Extended lesson interaction',()=>{
  it('explains an illegal ko recapture, then allows a changed layout and preserves the lead-in',()=>{
    render(19);
    expect(stone('C6')).toBe('B');
    tap('C7');
    expect(body('[role=alert]')).toContain('重现');
    expect(body('.ext-bar')).toContain('轮到白棋');
    tap('G4');tap('G7');tap('C7');
    expect(stone('C6')).toBe('empty');
    expect(body('.ext-feedback')).toContain('左边恢复');
    tap('C6');expect(body('[role=alert]')).toContain('重现');
    click('退一步');expect(stone('C6')).toBe('B');
    click('重做');expect(stone('C7')).toBe('W');
    click('回看前 1 手');expect(stone('G4')).toBe('empty');
    expect(stone('C7')).toBe('W');
    click('后一手');expect(stone('C6')).toBe('B');
    click('回到试下');expect(stone('G4')).toBe('W');
    click('重摆本图');expect(button('退一步').disabled).toBe(true);
    expect(stone('C6')).toBe('B');
  });

  it('uses group liberties, staged hints, alternatives and recovery without grading unknown moves',()=>{
    render(20);tap('A5');
    expect(body('.ext-inspect')).toContain('12 子 · 2 气');
    expect(document.querySelectorAll('.marker-liberty')).toHaveLength(2);
    click('标出候选');
    expect(document.querySelector('.ext-inspect')).toBeNull();
    expect(document.querySelectorAll('.marker-candidate')).toHaveLength(1);
    tap('C2');expect(body('.ext-unknown')).toContain('不判错');
    click('回到参考变化');expect(stone('C2')).toBe('empty');
    click('提示 1 · 看哪里');click('提示 2 · 找关系');
    expect(document.querySelectorAll('.ext-hints li')).toHaveLength(2);
    click('重摆本图');
    expect(document.querySelectorAll('.ext-hints li')).toHaveLength(0);
    click('停一手');click('停一手');
    expect(body('.ext-count')).toContain('中立 2 点');
    expect(button('停一手').disabled).toBe(true);
    click('退一步');expect(button('停一手').disabled).toBe(false);
    diagram(1);tap('A4');tap('B5');tap('D5');
    expect(body('.ext-bar')).toContain('提 3 子');
    expect(body('.ext-feedback')).toContain('接不归');
    diagram(2);tap('A5');tap('A4');tap('A5');
    expect(body('.ext-feedback')).toContain('回提合法');
  });

  it('only provides counted teaching results at the checked endpoint and shows the alternative',()=>{
    render(23);diagram(1);
    tap('E6');expect(document.querySelector('.ext-count')).toBeNull();
    click('示范下一手');expect(body('.ext-count')).toContain('黑减白 +1');
    act(()=>document.querySelector<HTMLButtonElement>('[aria-label="变化乙第2手 E6"]')!.click());
    expect(body('.ext-count')).toContain('黑减白 -1');
    expect(stone('E7')).toBe('empty');
    expect(body('.ext-lines summary')).toContain('已看 2 条');
    click('退一步');expect(document.querySelector('.ext-count')).toBeNull();
  });

  it('isolates scenes and chapters, supports reflection and passes self marks up to the hub',()=>{
    render(29);
    click('我会了');click('还想练习');
    expect(mark.mock.calls).toEqual([['learned'],['practice']]);
    const [,correct,distractor,reason]=extendedLessons.find(l=>l.number===29)!.check;
    const select = (value:string) => act(()=>Array.from(document.querySelectorAll<HTMLButtonElement>('.ext-answers button')).find(b=>b.textContent?.endsWith(value))!.click());
    select(distractor);
    expect(body('.ext-check .ext-note')).toContain('再检查');
    select(correct);
    expect(body('.ext-check .ext-note')).toContain(reason);
    click('再答一次');expect(body('.ext-check .ext-note')).toBe('');
    tap('G7');tap('D3');expect(stone('C3')).toBe('empty');
    diagram(1);
    expect(stone('C3')).toBe('B');
    expect(body('.ext-path')).toBe('');
    render(30);expect(body('.ext-bar')).toContain('第 4 手');
    expect(document.querySelectorAll('[role=gridcell]')).toHaveLength(361);
    expect(document.querySelector('a[href="#/learn/games/13"]')).toBeTruthy();
    render(42);expect(body('#lesson')).toContain('返回学习路线');
  });
});
