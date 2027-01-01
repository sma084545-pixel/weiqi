import { describe, it, expect } from 'vitest';
import { type StoragePort } from '../../src/core/persistence';
import { AVAILABLE_PUZZLES, type CatalogItem } from '../../src/features/puzzle-runner/catalog';
import { practiceCatalog } from '../../src/features/puzzle-runner/practice';
import { focusReading, hasFocus } from '../../src/features/puzzle-runner/focusLessons';
import { initialPuzzleState } from '../../src/features/puzzle-runner/grading';
import { actualFeedback, replayLine, cornerHints } from '../../src/features/puzzle-runner/reading';
import { filterEntries, defaults, indexCatalog } from '../../src/features/puzzle-runner/search';
import {
  createPuzzleProgressStore, editMistake, emptyPuzzleProgress,
  isDue, mistakeFor, currentAttempt, recordPuzzleAttempt, type PuzzleProgress,
} from '../../src/features/puzzle-runner/progress';

const all = [...AVAILABLE_PUZZLES, ...practiceCatalog()];
const lookup = (id: string) => all.find(e => e.puzzle.id === id)!;
const entries = indexCatalog(all);
const read = (id: string) => focusReading(lookup(id))!;
const id = 'XT-B001';
const mistake = (progress: PuzzleProgress) => mistakeFor(currentAttempt(progress, id, 1));
const now = new Date(2026, 11, 24, 12).getTime();

describe('annotated puzzle selection', () => {
  it('offers five sections and an actual transfer target on all 148 annotated positions', () => {
    const guided = all.filter(hasFocus);
    expect(guided).toHaveLength(148);
    expect(filterEntries(entries, { ...defaults, focus: true }, emptyPuzzleProgress())).toHaveLength(148);
    expect(filterEntries(entries, { ...defaults, focus: true, topic: '杀棋' }, emptyPuzzleProgress())
      .every(e => e.focus && e.topic === '杀棋')).toBe(true);
    const bodies = new Set<string>();
    for (const item of guided) {
      const lesson = focusReading(item)!;
      expect(lesson.next).not.toBe(item.puzzle.id);
      expect(lookup(lesson.next!)).toBeTruthy();
      expect(hasFocus(lookup(lesson.next!))).toBe(true);
      for (const field of [lesson.observe, lesson.plan, lesson.calculate, lesson.compare, lesson.transfer]) {
        expect(field.length).toBeGreaterThan(6);
        expect(field).not.toMatch(/undefined|NaN|null/);
      }
      bodies.add(lesson.calculate);
    }
    expect(bodies.size).toBeGreaterThan(130);
    expect(read(id).next).toBe('XT-B002');
    expect(read(id).compare).toContain('白 T19 立即提掉 S19');
    expect(read('XT-B002').plan).toContain('T2');
    expect(read('GGG-E007').compare).toContain('提回三子');
    expect(read('DISC-004').calculate).toContain('白 G5');
    expect(read('READ-H084').compare).toContain('E4、D3、F3、E2');
    expect(read('READ-E066').calculate).toContain('R4');
    expect(read('READ-I065').calculate).toContain('E4');
  });
  it('adapts the two observation hints to all 383 corner diagrams without changing the authored files', () => {
    const hints = practiceCatalog().filter(e => e.puzzle.id.startsWith('XT-')).map(item => {
      const start = initialPuzzleState(item.puzzle);
      if (!start.ok) throw Error(item.puzzle.id);
      return cornerHints(item.puzzle, start.value);
    });
    expect(hints).toHaveLength(383);
    expect(hints.every(h => h?.length === 2)).toBe(true);
    expect(hints[0]![0]).toContain('S19、T18');
    expect(hints[0]![1]).toContain('两口气之间');
    expect(hints[1]![1]).toContain('直线');
    expect(new Set(hints.map(h => h!.join(''))).size).toBeGreaterThan(300);
  });
  it('does not apply a guide outside its revision or to a locally published copy', () => {
    const original = lookup(id);
    const revised: CatalogItem = { ...original, puzzle: { ...original.puzzle, revision: 2 } };
    expect(focusReading(revised)).toBeNull();
    expect(hasFocus({ ...original, message: '当前设备发布的题目' })).toBe(false);
  });
  it('replays every positive and negative branch, with correct coordinate and capture evidence', () => {
    const fixture = lookup(id).puzzle;
    const wrong = replayLine(fixture, 'rasa');
    expect(wrong.map(e => e.title)).toEqual(['起手前', '第 1 手 · 黑S19', '第 2 手 · 白T19']);
    expect(wrong[2].state.board[0][17]).toBeNull();
    expect(wrong[2].state.board[0][18]).toBe('W');
    expect(actualFeedback(wrong[2].state, true)).toContain('提掉 S19');
    expect(replayLine(fixture, 'papa')).toHaveLength(0);
    let solutions = 0, refutations = 0;
    for (const item of practiceCatalog()) {
      const { lines, wrong } = item.practice!;
      solutions += lines.length;
      refutations += wrong?.length ?? 0;
      for (const line of [...lines, ...(wrong ?? [])]) {
        const frames = replayLine(item.puzzle, line);
        expect(frames.length, item.puzzle.id + ' ' + line).toBe(1 + line.length / 2);
        expect(frames.at(-1)?.state.moves).toHaveLength(line.length / 2);
        expect(frames.every(f => !!f.detail)).toBe(true);
      }
    }
    expect([solutions, refutations]).toEqual([1371, 1128]);
  }, 45_000);
});

describe('mistake notebook', () => {
  it('enrolls only a verified failure, preserves the old record until answered, and isolates revisions', () => {
    for (const verdict of ['illegal', 'unknown', 'discussion', 'success', 'invalid', 'continue'] as const)
      expect(mistake(recordPuzzleAttempt(emptyPuzzleProgress(), id, 1, verdict, []))).toBeNull();
    const p = recordPuzzleAttempt(emptyPuzzleProgress(), id, 1, 'failure', [], '', now);
    const before = currentAttempt(p, id, 1);
    delete before.mistake;
    expect(mistake(p)).toMatchObject({ failedAt: null, count: 1 });
    const p2 = recordPuzzleAttempt(p, id, 1, 'unknown', [], '', now);
    expect(mistake(p2)?.count).toBe(1);
    expect(mistakeFor(currentAttempt(p2, id, 2))).toBeNull();
    const removed = editMistake(p, id, 1, null);
    expect(mistake(removed)).toBeNull();
    expect(currentAttempt(removed, id, 1).attemptCount).toBe(1);
  });
  it('schedules 1, 3, 7 local days only on unassisted due successes, retains notes and allows relapse', () => {
    let p = recordPuzzleAttempt(emptyPuzzleProgress(), id, 1, 'failure', [], '黑S19 → 白T19', now);
    p = editMistake(p, id, 1, '先看看角尖');
    const query = (review: string, clock: number) =>
      filterEntries(entries, { ...defaults, review }, p, clock).map(e => e.item.puzzle.id);
    p = recordPuzzleAttempt(p, id, 1, 'success', [0], '', now);
    expect(query('due', now)).toEqual([id]);
    expect(mistake(p)?.reviewStep).toBe(0);
    for (const [start, end] of [[0, 1], [1, 4], [4, 11]]) {
      const t = now + start * 86_400_000;
      p = recordPuzzleAttempt(p, id, 1, 'success', [], '', t);
      const after = mistake(p)!;
      expect(after.due).toBe(now + end * 86_400_000);
      expect(query('later', t)).toEqual([id]);
      p = recordPuzzleAttempt(p, id, 1, 'success', [], '', t);
      expect(mistake(p)).toEqual(after);
    }
    p = recordPuzzleAttempt(p, id, 1, 'success', [], '', now + 11 * 86_400_000);
    expect(query('done', now)).toEqual([id]);
    expect(mistake(p)?.note).toBe('先看看角尖');
    p = recordPuzzleAttempt(p, id, 1, 'failure', [], '黑T18 → 白T19', now + 12 * 86_400_000);
    expect(isDue(mistake(p), now + 12 * 86_400_000)).toBe(true);
    expect(mistake(p)).toMatchObject({ note: '先看看角尖', reviewStep: 0, count: 2 });
    expect(currentAttempt(editMistake(p, id, 1, null), id, 1).completed).toBe(true);
  });
  it('uses the existing store and protects malformed extension data from an automatic overwrite', () => {
    let saved = '';
    const port: StoragePort = {
      getItem: () => saved || null, setItem: (_, s) => { saved = s; }, removeItem() {},
    };
    const store = createPuzzleProgressStore(port);
    const p = recordPuzzleAttempt(emptyPuzzleProgress(), id, 1, 'failure', [], '原题', now);
    expect(store.save(p).ok).toBe(true);
    expect(store.load()).toEqual({ ok: true, value: p });
    saved = saved.replace('"reviewStep":0', '"reviewStep":-1');
    expect(store.load().ok).toBe(false);
    expect(saved).toContain('"reviewStep":-1');
  });
});
