// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, afterEach, beforeEach, vi } from 'vitest';
import { PuzzleRunner } from '../../src/features/puzzle-runner/PuzzleRunner';
import { AVAILABLE_PUZZLES } from '../../src/features/puzzle-runner/catalog';
import { practiceCatalog } from '../../src/features/puzzle-runner/practice';
import { indexCatalog, filterEntries, defaults } from '../../src/features/puzzle-runner/search';
import {
  emptyPuzzleProgress,
  recordPuzzleAttempt,
  PUZZLE_PROGRESS_KEY,
} from '../../src/features/puzzle-runner/progress';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const entries = indexCatalog([...AVAILABLE_PUZZLES, ...practiceCatalog()]);
const find = (text: string) => filterEntries(entries, { ...defaults, text }, emptyPuzzleProgress());
const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  document.body.append(host);
  root = createRoot(host);
  localStorage.clear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  localStorage.clear();
});
const click = (selector: string) => act(() => host.querySelector<HTMLButtonElement>(selector)!.click());
const choose = (s: string, value: string) =>
  act(() => {
    const el = host.querySelector(s)!;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el.tagName === 'INPUT' ? 'input' : 'change', { bubbles: true }));
  });
const search = (value: string) => choose('input[type=search]', value);
const at = (row: number, col: number) => `[data-row="${row}"][data-col="${col}"]`;
it('indexes both catalogs, matches full-width IDs, combined keywords and aliases without indexing solutions', () => {
  expect(entries.length).toBe(653);
  expect(find('ＧＧＧ－ｅ０４２')[0].item.puzzle.id).toBe('GGG-E042');
  expect(find('角部 做活 入门').length).toBeGreaterThan(10);
  expect(find('角部 做活 入门').every((e) => e.topic === '做活' && e.level === 1)).toBe(true);
  expect(find('高阶对杀').every((e) => e.topic === '对杀' && e.level === 5)).toBe(true);
  expect(find('9路').every((e) => e.size === '9')).toBe(true);
  expect(find('snapback').map((x) => x.item.puzzle.id)).toContain('GGG-E042');
  expect(find('参考变化')).toHaveLength(0);
  expect(find('征子')[0].tags).toContain('征子');
  const tagged = filterEntries(entries, { ...defaults, tag: '倒扑' }, emptyPuzzleProgress());
  expect(tagged.length).toBeGreaterThan(0);
  expect(tagged.every((e) => e.tags.includes('倒扑'))).toBe(true);
  expect(find('GGG-E001')[0].item.practice?.lines).toHaveLength(2);
});
it('keeps revisioned attempts, never puts ungraded moves in the wrong-answer queue', () => {
  const p = recordPuzzleAttempt(
    recordPuzzleAttempt(emptyPuzzleProgress(), 'GGG-E001', 1, 'failure', []),
    'GGG-E002',
    1,
    'unknown',
    [],
  );
  const filtered = filterEntries(entries, { ...defaults, progress: '待复习' }, p);
  expect(filtered.map((x) => x.item.puzzle.id)).toEqual(['GGG-E001']);
});
it('follows a filtered queue even after completion removes a puzzle from the live results', () => {
  act(() => root.render(<PuzzleRunner />));
  search('LIB-00');
  choose('.library-selects select', '未做');
  click('[data-open="LIB-001"]');
  choose('[data-testid=number-answer]', '4');
  click('.answer-actions .primary-button');
  expect(host.textContent).toContain('已达到标准');
  click('.puzzle-footer-nav .primary-button');
  expect(host.querySelector('.puzzle-id')?.textContent).toContain('LIB-002');
  click('.back-link');
  expect(host.querySelectorAll('.puzzle-card')).toHaveLength(4);
  expect(host.querySelector('[data-id="LIB-001"]')).toBeNull();
});
it('plays alternative white replies on a cropped board and prevents off-tree grading', () => {
  vi.useFakeTimers();
  act(() => root.render(<PuzzleRunner />));
  search('ggg-e002');
  click('[data-open="GGG-E002"]');
  expect(host.querySelectorAll('[role=gridcell]').length).toBeLessThan(361);
  click('.practice-switch button');
  expect(host.querySelectorAll('[role=gridcell]')).toHaveLength(361);
  click(at(0, 0));
  expect(host.textContent).toContain('目前未能判断');
  click(at(18, 17));
  expect(host.querySelector(at(18, 17))?.getAttribute('data-stone')).toBe('empty');
  click('.answer-actions .outline-button');
  click('.practice-switch button');
  choose('select[aria-label=参考变化]', '1');
  click(at(18, 17));
  act(() => vi.advanceTimersByTime(600));
  expect(host.querySelector(at(17, 17))?.getAttribute('data-stone')).toBe('W');
  click(at(15, 18));
  expect(host.textContent).toContain('已达到标准');
  expect(JSON.parse(localStorage.getItem(PUZZLE_PROGRESS_KEY)!).attempts['GGG-E002@1'].completed).toBe(true);
});
it('turns a published refutation into a retry and clears results without mutating the catalog', () => {
  vi.useFakeTimers();
  const item = practiceCatalog().find(
    (e) =>
      e.puzzle.id.startsWith('XT-B') &&
      e.puzzle.answer.type === 'move-tree' &&
      e.puzzle.answer.nodes.some((n) => n.outcome === 'failure'),
  )!;
  act(() => root.render(<PuzzleRunner initialSelectedId={item.puzzle.id} />));
  const a = item.puzzle.answer;
  if (a.type !== 'move-tree') throw Error();
  const bad = a.nodes.find((n) => n.outcome === 'failure')!.move;
  if (bad?.type !== 'place') throw Error();
  click(at(bad.at.row, bad.at.col));
  act(() => vi.advanceTimersByTime(600));
  expect(host.textContent).toContain('合法反驳');
  click('.answer-actions .outline-button');
  expect(host.querySelector(at(bad.at.row, bad.at.col))?.getAttribute('data-stone')).toBe('empty');
  click('.back-link');
  search('不可能匹配的词');
  expect(host.textContent).toContain('没有符合');
  click('.empty-results button');
  expect(host.querySelectorAll('.puzzle-card')).toHaveLength(18);
});
