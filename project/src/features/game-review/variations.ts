import type {Color, Coord, GameEvent, GameState, Position, Size, StoneValue} from '../../core/content.generated';
import type {AiDifficulty} from '../../core/analysis/ai-contract';
import {inBounds} from '../../core/coordinates';
import {RULE_ERROR_ZH, rulesEngine, type BoardMatrix, type Result} from '../../core/rules';
import type {GuidedOptions, HintUse} from '../guided-play/types';
import {continueHistory, snapshotAt, type ReviewRecord} from './model';
import type {ScoringDraft} from '../full-game/model';

export type ReviewPoint = {lineId: string | null; step: number};
export type ContinuationMode = 'pair' | 'variation' | 'ai' | 'guided';
export type AssistantSettings =
  | {mode: 'ai'; humanColor: Color; difficulty: AiDifficulty}
  | {mode: 'guided'; options: GuidedOptions; hintUses: HintUse[]};
export type SetupEdit = {at: Coord; stone: StoneValue};

interface LineBase {
  id: string;
  name: string;
  fork: ReviewPoint;
  cursor: number;
}

export type PlayVariation = LineBase & {
  mode: ContinuationMode;
  events: GameEvent[];
  setupTurn?: Color;
  exactFork?: true;
  assistant?: AssistantSettings;
  draft?: {step: number; scoring: ScoringDraft};
};
export type SetupVariation = LineBase & {mode: 'setup'; edits: SetupEdit[]};
export type Variation = PlayVariation | SetupVariation;

export const modeLabels: Record<Variation['mode'], string> = {
  pair: '双人续弈', variation: '复盘变化', ai: 'AI 对弈', guided: 'AI 辅助训练', setup: '自由摆棋',
};
export const lineLength = (line: Variation) => line.mode === 'setup' ? line.edits.length : line.events.length;
export const reviewLines = (record: ReviewRecord) => record.variations ?? [];
export const lineById = (record: ReviewRecord, id: string | null) => reviewLines(record).find(line => line.id === id);

type PlayPath = {kind: 'game'; game: GameState; floor: number; note: string};
type SetupPath = {kind: 'setup'; frames: BoardMatrix[]; size: Size; toPlay: Color; komi: number};
export type ReviewPath = PlayPath | SetupPath;

// Stored arrays are replaced on edit. A child always points at an immutable parent prefix.
const pathCache = new WeakMap<GameEvent[] | SetupEdit[], {source: GameState; path: ReviewPath}>();
const unwrap = <T>(result: Result<T>): T => {
  if (!result.ok) throw Error(RULE_ERROR_ZH[result.error.code]);
  return result.value;
};
const engineMode = (mode: ContinuationMode) => mode === 'ai' ? 'free' : mode;
export const newLineId = () => `BRANCH-${crypto.randomUUID()}`;

export function shownGame(path: PlayPath, step: number): GameState {
  return snapshotAt(path.game, path.floor + step);
}

export function replayReviewEvents(start: GameState, events: readonly GameEvent[]): GameState {
  let game = start;
  for (const event of events) {
    game = unwrap(rulesEngine.applyRecordedEvent(game, event));
    // The engine normalizes actions. Refuse an altered or noncanonical event in storage.
    if (!sameEvent(event, game.moves.at(-1)!)) throw Error('复盘着法与重放结果不一致。');
  }
  return game;
}

export function sameEvent(left: GameEvent, right: GameEvent): boolean {
  if (left.type !== right.type) return false;
  // JSON properties can arrive in a different order in legacy JSON or backups.
  const canonical = (event: GameEvent) => {
    if (event.type === 'place') return [event.type, event.color, event.at.row, event.at.col];
    if (event.type === 'pass' || event.type === 'resign') return [event.type, event.color];
    if (event.type === 'resume') return [event.type, event.requestedBy];
    const {deadStones, neutralPoints, confirmedBy} = event.agreement;
    const points = (coords: Coord[]) => coords.map(({row, col}) => [row, col]);
    return [event.type, points(deadStones), points(neutralPoints), confirmedBy];
  };
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}

export function reviewPath(record: ReviewRecord, lineId: string | null): ReviewPath {
  const lines = new Map(reviewLines(record).map(line => [line.id, line]));
  const pending: Variation[] = [];
  let path: ReviewPath = {kind: 'game', game: record.game, floor: 0, note: ''};
  while (lineId !== null) {
    const line = lines.get(lineId);
    if (!line || pending.length >= lines.size) throw Error('找不到这条变化的有效起点。');
    const cached = pathCache.get(line.mode === 'setup' ? line.edits : line.events);
    if (cached?.source === record.game) { path = cached.path; break; }
    pending.push(line);
    lineId = line.fork.lineId;
  }
  while (pending.length) path = buildPath(record.game, path, pending.pop()!);
  return path;
}

function buildPath(source: GameState, parent: ReviewPath, line: Variation): ReviewPath {
  let path: ReviewPath;
  if (line.mode === 'setup') {
    const selected = parent.kind === 'game' ? shownGame(parent, line.fork.step) : null;
    const first = parent.kind === 'setup' ? parent.frames[line.fork.step] : selected!.board;
    const frames = [first];
    for (const {at, stone} of line.edits) {
      if (!inBounds(at, first.length)) throw Error('摆棋坐标超出棋盘。');
      frames.push(frames.at(-1)!.map((row, index) => index === at.row
        ? row.map((value, col) => col === at.col ? stone : value)
        : row));
    }
    path = {kind: 'setup', frames, size: first.length as Size,
      toPlay: parent.kind === 'setup' ? parent.toPlay : selected!.toPlay,
      komi: parent.kind === 'setup' ? parent.komi : selected!.komi};
  } else {
    let start: GameState;
    let note: string;
    if (parent.kind === 'setup') {
      const board = parent.frames[line.fork.step];
      const stones = board.flatMap((row, r) => row.flatMap((color, col) => color ? [{row: r, col, color}] : []));
      const setup: Position = {schemaVersion: 1, id: `SETUP-${line.id}`, revision: 1, rulesetId: 'GO-CLUB-AREA-1',
        kind: 'Position', size: parent.size, toPlay: line.setupTurn ?? parent.toPlay, stones, historyPolicy: 'fresh-setup', history: null};
      const valid = rulesEngine.startGame(setup, {mode: 'full-game', komi: parent.komi, gameId: line.id});
      if (!valid.ok) throw Error('摆棋暂不能开局。请先移除或调整无气的棋块。');
      start = valid.value;
      note = '此棋局从验证过的摆棋局面起算，先前劫史未知。';
      if (line.mode === 'ai' || line.mode === 'guided') {
        start = continueHistory(start, 0, engineMode(line.mode)).match.game!;
      }
    } else if (line.exactFork) {
      start = shownGame(parent, line.fork.step);
      note = parent.note;
    } else {
      const continued = continueHistory(parent.game, parent.floor + line.fork.step, engineMode(line.mode));
      start = continued.match.game!;
      note = continued.note;
    }
    path = {kind: 'game', game: replayReviewEvents(start, line.events), floor: start.moves.length, note};
  }
  pathCache.set(line.mode === 'setup' ? line.edits : line.events, {source, path});
  return path;
}

export function nextVariationName(record: ReviewRecord, mode: Variation['mode']): string {
  const names = new Set(reviewLines(record).map(line => line.name));
  let number = 1;
  while (names.has(`${modeLabels[mode]} ${number}`)) number++;
  return `${modeLabels[mode]} ${number}`;
}

export function attachVariation(record: ReviewRecord, line: Variation): ReviewRecord {
  const parent = lineById(record, line.fork.lineId);
  const length = parent ? lineLength(parent) : record.game.moves.length;
  if ((line.fork.lineId !== null && !parent) || !Number.isInteger(line.fork.step) || line.fork.step < 0 || line.fork.step > length) {
    throw Error('请选择有效的分支起点。');
  }
  const next = {...record, activeId: line.id, variations: [...reviewLines(record), line]};
  reviewPath(next, line.id);
  return next;
}

export function newVariation(record: ReviewRecord, point: ReviewPoint, mode: Variation['mode'],
                             assistant?: AssistantSettings, setupTurn?: Color): Variation {
  const line = {id: newLineId(), name: nextVariationName(record, mode), fork: point, cursor: 0};
  return mode === 'setup' ? {...line, mode, edits: []} : {...line, mode, events: [], assistant, setupTurn};
}

export function replaceVariation(record: ReviewRecord, next: Variation): ReviewRecord {
  return {...record, activeId: next.id, variations: reviewLines(record).map(line => line.id === next.id ? next : line)};
}

export function appendVariationEvents(record: ReviewRecord, line: PlayVariation, next: GameState): ReviewRecord {
  const path = reviewPath(record, line.id) as PlayPath;
  if (next.id !== path.game.id || next.komi !== path.game.komi ||
      JSON.stringify(next.setup) !== JSON.stringify(path.game.setup) || next.moves.length < path.floor ||
      next.moves.slice(0, path.floor).some((event, i) => !sameEvent(event, path.game.moves[i]))) {
    throw Error('续弈起点已变化，请返回棋谱再打开此变化。');
  }
  const events = next.moves.slice(path.floor);
  const commonLength = Math.min(line.events.length, events.length);
  let common = 0;
  while (common < commonLength && sameEvent(line.events[common], events[common])) common++;
  if (common < commonLength) {
    const child = {...newVariation(record, {lineId: line.id, step: common}, line.mode, line.assistant) as PlayVariation, exactFork: true as const};
    const withParentCursor = replaceVariation(record, {...line, cursor: common});
    return appendVariationEvents(attachVariation(withParentCursor, child), child, next);
  }
  if (events.length === line.events.length && line.cursor === events.length) return record;
  const revised = {...line, cursor: events.length, events: events.length > line.events.length ? events : line.events};
  if (revised.events !== line.events) pathCache.set(revised.events,
    {source: record.game, path: {...path, game: snapshotAt(next, next.moves.length)}});
  return replaceVariation(record, revised);
}

/** Recreate the assistant controller's redo stack using its saved line, bounded by its own fork. */
export function resumableVariation(path: PlayPath, step: number): GameState {
  let game = path.game;
  while (game.moves.length > path.floor + step) game = unwrap(rulesEngine.undo(game));
  return game;
}

export function variationSubtree(record: ReviewRecord, id: string): Set<string> {
  const ids = new Set([id]);
  for (const line of reviewLines(record)) if (line.fork.lineId && ids.has(line.fork.lineId)) ids.add(line.id);
  return ids;
}
