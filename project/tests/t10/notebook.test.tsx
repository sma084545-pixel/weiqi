// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, afterEach, beforeEach, expect, vi } from 'vitest';
import { PuzzleRunner } from '../../src/features/puzzle-runner/PuzzleRunner';
import { PUZZLE_PROGRESS_KEY, type PuzzleProgress } from '../../src/features/puzzle-runner/progress';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  document.body.append(host);
  localStorage.clear();
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  localStorage.clear();
});

const q = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!;
const click = (selector: string) => act(() => q(selector).click());
function button(name: string) {
  const el = [...host.querySelectorAll('button')].find(b => b.textContent === name);
  expect(el).toBeTruthy();
  act(() => el!.click());
}
function edit(selector: string, value: string) {
  const el = host.querySelector(selector)!;
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}
const stored = () => JSON.parse(localStorage.getItem(PUZZLE_PROGRESS_KEY)!) as PuzzleProgress;
const at = (r: number, c: number) => '[data-row="' + r + '"][data-col="' + c + '"]';

it('keeps a wrong response + note across remount, separates aided practice and deletes only the entry', () => {
  act(() => root.render(<PuzzleRunner initialSelectedId="LIB-001" />));
  expect(host.querySelector('.guide-toggle')).toBeNull();
  edit('[data-testid=number-answer]', '3');
  button('提交回答');
  expect(stored().attempts['LIB-001@1'].mistake?.answer).toContain('填写了 3');
  click('.guide-toggle');
  expect(q('.study-guide').textContent).toContain('D5');
  button('隐藏答案再练');
  expect(host.querySelector('.guide-toggle')).toBeNull();
  click('.hint-panel li button');
  click('.hint-panel li button'); // hiding the hint does not undo its use
  edit('[data-testid=number-answer]', '4');
  button('提交回答');
  expect(stored().attempts['LIB-001@1'].mistake?.reviewStep).toBe(0);
  click('.back-link');
  click('[data-testid=show-notebook]');
  expect(host.querySelectorAll('.puzzle-card')).toHaveLength(1);
  click('.notebook-entry summary');
  edit('.notebook-entry textarea', '不数斜角');
  button('保存笔记');
  act(() => root.render(<PuzzleRunner key="reloaded" initialReview />));
  expect(q('.notebook-entry textarea').value).toBe('不数斜角');
  click('.start-review');
  edit('[data-testid=number-answer]', '4');
  button('提交回答');
  expect(stored().attempts['LIB-001@1'].mistake?.reviewStep).toBe(1);
  click('.back-link');
  button('移出错题本');
  button('确认移除');
  expect(stored().attempts['LIB-001@1']).toMatchObject({ completed: true, mistake: null, attemptCount: 3 });
  expect(host.textContent).toContain('错题本还是空的');
});

it('plays a verified refutation on a separate board, offers its paired exercise and leaves the trial untouched', () => {
  vi.useFakeTimers();
  act(() => root.render(<PuzzleRunner initialSelectedId="XT-B001" />));
  click('.puzzle-board-panel ' + at(0, 17));
  act(() => vi.advanceTimersByTime(550));
  expect(stored().attempts['XT-B001@1'].mistake?.answer).toContain('黑S19 → 白T19');
  click('.guide-toggle');
  expect(host.querySelectorAll('.study-guide dt')).toHaveLength(5);
  edit('.guided-replay select', '1');
  button('下一步');
  expect(q('.guided-replay ' + at(0, 17)).dataset.stone).toBe('B');
  expect(q('.puzzle-board-panel ' + at(0, 17)).dataset.stone).toBe('empty');
  button('下一步');
  expect(q('.guided-replay ' + at(0, 17)).dataset.stone).toBe('empty');
  expect(q('.replay-observation').textContent).toContain('提掉 S19');
  expect(stored().attempts['XT-B001@1'].attemptCount).toBe(1);
  click('.transfer-button');
  expect(q('.puzzle-id').textContent).toContain('XT-B002');
  expect(host.querySelector('.study-guide')).toBeNull();
});

it('never adds an uncovered move to the notebook even after opening a teaching line', () => {
  act(() => root.render(<PuzzleRunner initialSelectedId="GGG-E002" />));
  click('.practice-switch button');
  click('.puzzle-board-panel ' + at(0, 0));
  expect(host.textContent).toContain('目前未能判断');
  click('.guide-toggle');
  click('.back-link');
  click('[data-testid=show-notebook]');
  expect(host.textContent).toContain('错题本还是空的');
  expect(stored().attempts['GGG-E002@1']).toMatchObject({ lastVerdict: 'unknown', mistake: null });
});
