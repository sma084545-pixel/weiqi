import type { StoragePort } from '../../core/persistence';
import type { PuzzleVerdict } from './grading';

export const PUZZLE_PROGRESS_KEY = 'go-club:puzzle-progress:v1';
export type Mistake = {
  count: number;
  failedAt: number | null;
  answer: string;
  reviewStep: number;
  due: number | null;
  note: string;
};
export type PuzzleAttempt = {
  puzzleId: string;
  puzzleRevision: number;
  attemptCount: number;
  hintLevels: number[];
  lastVerdict: PuzzleVerdict;
  completed: boolean;
  // Absent on 0.30 records, null when removed from the notebook.
  mistake?: Mistake | null;
};
export type PuzzleProgress = {
  schemaVersion: 1;
  id: 'LOCAL-T10-PUZZLE-PROGRESS';
  revision: number;
  rulesetId: 'GO-CLUB-AREA-1';
  attempts: Record<string, PuzzleAttempt>;
};
export type ProgressResult<T> = { ok: true; value: T } | { ok: false; message: string; fallback: T };
export const emptyPuzzleProgress = (): PuzzleProgress => ({
  schemaVersion: 1, id: 'LOCAL-T10-PUZZLE-PROGRESS', revision: 1,
  rulesetId: 'GO-CLUB-AREA-1', attempts: {},
});
export const attemptKey = (id: string, revision: number) => `${id}@${revision}`;

const intervals = [1, 3, 7];
const validTime = (t: number | null) => t === null || (Number.isSafeInteger(t) && t >= 0 && t <= 8.64e15);
function validMistake(m: Mistake) {
  return m && Number.isSafeInteger(m.count) && m.count >= 1 &&
    Number.isInteger(m.reviewStep) && m.reviewStep >= 0 && m.reviewStep <= intervals.length + 1 &&
    typeof m.answer === 'string' && m.answer.length <= 450 &&
    typeof m.note === 'string' && m.note.length <= 240 &&
    validTime(m.failedAt) && validTime(m.due) && (m.due === null) === (m.reviewStep > intervals.length);
}

function validAttempt(value: unknown): value is PuzzleAttempt {
  if (!value || typeof value !== 'object') return false;
  const item = value as PuzzleAttempt;
  return typeof item.puzzleId === 'string' && Number.isInteger(item.puzzleRevision) &&
    Number.isInteger(item.attemptCount) && item.attemptCount >= 0 &&
    Array.isArray(item.hintLevels) && item.hintLevels.every(n => Number.isInteger(n) && n >= 0 && n <= 2) &&
    typeof item.lastVerdict === 'string' && typeof item.completed === 'boolean' &&
    (item.mistake == null || validMistake(item.mistake));
}

function validProgress(value: unknown): value is PuzzleProgress {
  if (!value || typeof value !== 'object') return false;
  const progress = value as PuzzleProgress;
  return progress.schemaVersion === 1 && progress.id === 'LOCAL-T10-PUZZLE-PROGRESS' &&
    progress.rulesetId === 'GO-CLUB-AREA-1' && Number.isInteger(progress.revision) && progress.revision >= 1 &&
    !!progress.attempts && typeof progress.attempts === 'object' && !Array.isArray(progress.attempts) &&
    Object.entries(progress.attempts).every(([k, a]) =>
      validAttempt(a) && k === attemptKey(a.puzzleId, a.puzzleRevision));
}

export function createPuzzleProgressStore(port: StoragePort) {
  return {
    load(): ProgressResult<PuzzleProgress> {
      const fallback = emptyPuzzleProgress();
      try {
        const raw = port.getItem(PUZZLE_PROGRESS_KEY);
        if (raw === null) return { ok: true, value: fallback };
        const parsed: unknown = JSON.parse(raw);
        return validProgress(parsed) ? { ok: true, value: parsed }
          : { ok: false, message: '本机题目记录格式不正确，原记录已保留。', fallback };
      } catch {
        return { ok: false, message: '暂时无法读取本机题目记录，本次仍可继续作答。', fallback };
      }
    },
    save(progress: PuzzleProgress): ProgressResult<PuzzleProgress> {
      if (!validProgress(progress)) return { ok: false, message: '题目记录格式不正确，未覆盖旧记录。', fallback: progress };
      try {
        port.setItem(PUZZLE_PROGRESS_KEY, JSON.stringify(progress));
        return { ok: true, value: progress };
      } catch {
        return { ok: false, message: '暂时无法保存本机题目记录，本次作答仍可继续。', fallback: progress };
      }
    },
  };
}

// A legacy progress record only proves the latest verdict. Never infer earlier failures.
export function mistakeFor(attempt?: PuzzleAttempt): Mistake | null {
  if (!attempt) return null;
  if (attempt.mistake !== undefined) return attempt.mistake;
  return attempt.lastVerdict === 'failure'
    ? { count: 1, failedAt: null, answer: '', reviewStep: 0, due: 0, note: '' }
    : null;
}
export const isDue = (m: Mistake | null, now = Date.now()) => !!m && m.due !== null && m.due <= now;

export function recordPuzzleAttempt(
  progress: PuzzleProgress, id: string, puzzleRevision: number, verdict: PuzzleVerdict, hints: number[],
  answer = '', now = Date.now(),
): PuzzleProgress {
  const key = attemptKey(id, puzzleRevision), previous = progress.attempts[key];
  const hintLevels = [...new Set([...(previous?.hintLevels ?? []), ...hints])].sort();
  let mistake = mistakeFor(previous);
  if (verdict === 'failure') {
    mistake = {
      count: (mistake?.count ?? 0) + 1, failedAt: now, answer: answer.slice(0, 450),
      reviewStep: 0, due: now, note: mistake?.note ?? '',
    };
  } else if (mistake && verdict === 'success' && !hints.length && isDue(mistake, now)) {
    const days = intervals[mistake.reviewStep];
    const date = new Date(now);
    if (days) date.setDate(date.getDate() + days);
    mistake = { ...mistake, reviewStep: mistake.reviewStep + 1, due: days ? date.getTime() : null };
  }
  const attempt: PuzzleAttempt = {
    puzzleId: id, puzzleRevision, attemptCount: (previous?.attemptCount ?? 0) + 1,
    hintLevels, lastVerdict: verdict, completed: Boolean(previous?.completed ||
      verdict === 'success' || verdict === 'discussion'), mistake,
  };
  return { ...progress, revision: progress.revision + 1, attempts: { ...progress.attempts, [key]: attempt } };
}

export function currentAttempt(progress: PuzzleProgress, id: string, revision: number) {
  return progress.attempts[attemptKey(id, revision)];
}

// Only modify notebook metadata. Preserve completion, hint history, and revision boundaries.
export function editMistake(progress: PuzzleProgress, id: string, revision: number, note: string | null) {
  const key = attemptKey(id, revision), attempt = progress.attempts[key];
  const record = mistakeFor(attempt);
  if (!record) return progress;
  const mistake = note === null ? null : { ...record, note: note.slice(0, 240) };
  return {
    ...progress, revision: progress.revision + 1,
    attempts: { ...progress.attempts, [key]: { ...attempt, mistake } },
  };
}
