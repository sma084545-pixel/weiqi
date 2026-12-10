import type {StoragePort} from '../../core/persistence';
import type {Color,GameState} from '../../core/content.generated';
import {isAiDifficulty} from '../../core/analysis/ai-contract';
import {inBounds} from '../../core/coordinates';
import {rulesEngine,MAX_GAME_BYTES} from '../../core/rules';
import {createAiSessionStore} from '../ai-game/storage';
import {validGuidedOptions} from '../guided-play/model';
import {createGuidedPlayStore} from '../guided-play/storage';
import {continueHistory, type ReviewBranch, type ReviewRecord} from './model';
import {lineLength, reviewLines, reviewPath, sameEvent, type PlayVariation, type Variation} from './variations';

const prefix='go-club:full-game:review:';
export const reviewIdPattern = /^REVIEW-[a-f0-9]+$/;
const lineIdPattern = /^BRANCH-[a-zA-Z0-9-]{1,100}$/;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const color = (value: unknown): value is Color => value === 'B' || value === 'W';
const step = (value: unknown, limit: number) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= limit;
const invalidVariation = () => { throw Error('变化记录未通过格式或规则校验。'); };

/** A deterministic bucket plus full equality check; hash is an index, never authentication. */
function sourceKey(game:GameState){let hash=14695981039346656037n;const text=JSON.stringify([game.id,game.setup,game.komi,game.moves]);for(let i=0;i<text.length;i++)hash=BigInt.asUintN(64,(hash^BigInt(text.charCodeAt(i)))*1099511628211n);return hash.toString(16);}

function readOriginal(value: unknown): GameState {
  if (!object(value) || value.format !== 'events-v1') {
    const restored = rulesEngine.restoreGame(value);
    if (!restored.ok || restored.value.mode !== 'full-game') throw Error('原棋谱未通过重放校验。');
    return restored.value;
  }
  if (typeof value.id !== 'string' || !Number.isSafeInteger(value.revision) ||
      !Array.isArray(value.events) || Number(value.revision) < value.events.length + 1) {
    throw Error('原棋谱格式有误。');
  }
  const started = rulesEngine.startGame(value.setup as GameState['setup'],
    {mode: 'full-game', gameId: value.id, komi: value.komi as number});
  if (!started.ok) throw Error('原棋谱起点未通过校验。');
  let game = started.value;
  for (const event of value.events) {
    const next = rulesEngine.applyRecordedEvent(game, event);
    if (!next.ok || !sameEvent(event, next.value.moves.at(-1)!)) throw Error('原棋谱未通过重放校验。');
    game = next.value;
  }
  return game;
}

function validateVariations(record: ReviewRecord) {
  if (record.variations !== undefined && !Array.isArray(record.variations)) invalidVariation();
  const seen = new Map<string, Variation>();
  for (const line of reviewLines(record)) {
    if (!line || typeof line.id !== 'string' || !lineIdPattern.test(line.id) || seen.has(line.id) ||
        typeof line.name !== 'string' || !line.name.trim() || line.name.length > 64 || !object(line.fork)) invalidVariation();
    const parent = line.fork.lineId === null ? null : seen.get(line.fork.lineId);
    if (parent === undefined || !step(line.fork.step, parent ? lineLength(parent) : record.game.moves.length)) invalidVariation();
    if (line.mode === 'setup') {
      if (!Array.isArray(line.edits) || line.edits.some(edit => !object(edit) || !object(edit.at) ||
          !inBounds(edit.at, record.game.size) || (edit.stone !== null && !color(edit.stone)))) invalidVariation();
    } else {
      if (!['pair', 'variation', 'ai', 'guided'].includes(line.mode) || !Array.isArray(line.events) ||
          (line.setupTurn !== undefined && (parent?.mode !== 'setup' || !color(line.setupTurn))) ||
          (line.exactFork !== undefined && (line.exactFork !== true || !parent || parent.mode !== line.mode))) invalidVariation();
      const assistant = line.assistant;
      if (line.mode === 'ai') {
        if (!assistant || assistant.mode !== 'ai' || !isAiDifficulty(assistant.difficulty) || !color(assistant.humanColor)) invalidVariation();
      } else if (line.mode === 'guided') {
        if (!assistant || assistant.mode !== 'guided' || !validGuidedOptions(assistant.options) ||
            assistant.options.size !== record.game.size || !Array.isArray(assistant.hintUses) ||
            assistant.hintUses.length > 500 || assistant.hintUses.some(hint => !hint || typeof hint.path !== 'string' ||
            hint.path.length > 32_000 || !step(hint.index, Number.MAX_SAFE_INTEGER) || ![1, 2, 3, 4].includes(hint.level))) invalidVariation();
      } else if (assistant !== undefined) invalidVariation();
      const draft = line.draft;
      if (draft !== undefined && (!draft || !step(draft.step, line.events.length) || !object(draft.scoring) ||
          !Array.isArray(draft.scoring.deadStones) || draft.scoring.deadStones.some(at => !object(at) || !inBounds(at, record.game.size)) ||
          !Array.isArray(draft.scoring.confirmedBy) || draft.scoring.confirmedBy.length > 1 ||
          draft.scoring.confirmedBy.some(value => value !== 'B'))) invalidVariation();
    }
    if (!step(line.cursor, lineLength(line))) invalidVariation();
    seen.set(line.id, line);
  }
  if (record.activeId != null && !seen.has(record.activeId)) invalidVariation();
}

export function parseReviewRecord(text:string):ReviewRecord {
  if(new TextEncoder().encode(text).length>MAX_GAME_BYTES+200_000)throw Error('复盘记录过大。');
  const d=JSON.parse(text);
  if(d?.schemaVersion!==1||d.rulesetId!=='GO-CLUB-AREA-1'||d.kind!=='GameReview'||typeof d.id!=='string'||!reviewIdPattern.test(d.id)||!Number.isSafeInteger(d.revision)||d.revision<1||!color(d.humanColor)||typeof d.title!=='string'||d.title.length>120||!Array.isArray(d.branches)||d.branches.length>100)throw Error('复盘记录格式有误。');
  const game = readOriginal(d.game);
  if(d.id!==`REVIEW-${sourceKey(game)}`||!step(d.cursor,game.moves.length))throw Error('复盘索引或位置无效。');
  const ids=new Set<string>();
  for(const b of d.branches as ReviewBranch[]){if(!b||!lineIdPattern.test(b.id)||ids.has(b.id)||!['free','guided'].includes(b.mode)||!color(b.humanColor)||!isAiDifficulty(b.difficulty)||!step(b.index,game.moves.length)||!step(b.floor,game.moves.length+1)||typeof b.createdAt!=='string')throw Error('旧分支记录无效。');ids.add(b.id);}
  const record: ReviewRecord = {...d, game};
  validateVariations(record);
  return record;
}

function reviewJson(record:ReviewRecord) {
  const {id, revision, setup, komi, moves} = record.game;
  const stored = {...record, game: {format: 'events-v1', id, revision, setup, komi, events: moves}};
  const text = JSON.stringify(stored);
  if (text.length > 5_000_000) throw Error('这份复盘超过本机备份的单条存储限额。');
  return text;
}

export function saveReviewRecord(port:StoragePort, record:ReviewRecord) {
  port.setItem(prefix + record.id, reviewJson(record));
}

export async function commitReviewRecord(port: StoragePort, record: ReviewRecord, revision: number) {
  const key = prefix + record.id;
  const previous = port.getItem(key);
  if (previous === null || JSON.parse(previous).revision !== revision) {
    throw Error('棋谱已在其他页面更新。请重新打开棋谱。');
  }
  const text = reviewJson(record);
  if (!port.setItemIfCurrent) {
    port.setItem(key, text);
  } else if (!await port.setItemIfCurrent(key, previous, text)) {
    throw Error('棋谱已在其他页面更新。请重新打开棋谱。');
  }
}

export function reviewLibrary(port: StoragePort) {
  const keys = port.keys?.() ?? Array.from({length: (port as Partial<Storage>).length ?? 0},
    (_, i) => (port as Storage).key(i) ?? '');
  const entries: {id: string; title: string; count: number; size?: number}[] = [];
  for (const key of keys) {
    if (!key.startsWith(prefix)) continue;
    const id = key.slice(prefix.length);
    if (!reviewIdPattern.test(id)) continue;
    try {
      const data = JSON.parse(port.getItem(key) ?? 'null');
      if (data?.id !== id || data.kind !== 'GameReview') continue;
      entries.push({id, title: typeof data.title === 'string' ? data.title : '已保存棋谱',
        count: (data.variations?.length ?? 0) + (data.branches?.length ?? 0), size: data.game?.setup?.size});
    } catch { entries.push({id, title: '待检查的棋谱', count: 0}); }
  }
  return entries;
}

export function loadReviewRecord(port: StoragePort, id: string): ReviewRecord {
  if (!reviewIdPattern.test(id)) throw Error('复盘编号无效。');
  const stored = port.getItem(prefix + id);
  if (stored === null) throw Error('当前设备没有这份棋谱。');
  const record = parseReviewRecord(stored);
  if (record.id !== id) throw Error('复盘索引与原棋谱不一致。');
  let migrated = false;
  const unavailable: ReviewBranch[] = [];
  const variations = [...reviewLines(record)];
  for (const branch of record.branches) {
    if (variations.some(line => line.id === branch.id)) { migrated = true; continue; }
    try {
      const line = migrateBranch(port, record, branch);
      reviewPath({...record, variations: [...variations, line]}, line.id);
      variations.push(line);
      migrated = true;
    } catch {
      unavailable.push(branch);
    }
  }
  // The old session keys stay intact. Only the successfully reconstructed lines enter the tree.
  return migrated ? {...record, variations, branches: unavailable} : record;
}

function migrateBranch(port: StoragePort, record: ReviewRecord, branch: ReviewBranch): PlayVariation {
  const scoped = branchStoragePort(port, branch.id);
  const ai = branch.mode === 'free' ? createAiSessionStore(scoped).load() : null;
  const guided = branch.mode === 'guided' ? createGuidedPlayStore(scoped).load() : null;
  const session = guided?.ok ? guided.session : null;
  const match = ai?.ok ? ai.match : session?.match;
  const current = match?.game;
  let seed = continueHistory(record.game, branch.index, branch.mode);
  // Older guided retries could fork again from an inherited move. Their saved session records the revised floor.
  const retryIndex = session?.historyBranch?.startEventCount;
  if (session?.parentSessionId && retryIndex !== undefined && retryIndex < seed.floor) {
    seed = continueHistory(record.game, retryIndex, branch.mode);
  }
  const start = seed.match.game!;
  if (!current || current.moves.length < seed.floor ||
      JSON.stringify(start.setup) !== JSON.stringify(current.setup) || start.komi !== current.komi ||
      start.moves.some((event, index) => !sameEvent(event, current.moves[index]))) {
    throw Error('旧分支与原棋谱的起点不匹配。');
  }
  const lastRedo = current.redoStack[0];
  const events = (lastRedo?.moves ?? current.moves).slice(seed.floor);
  const index = retryIndex !== undefined && retryIndex < branch.floor && session?.parentSessionId ? retryIndex : branch.index;
  const line: PlayVariation = {id: branch.id, name: `${branch.mode==='free'?'AI 对弈':'AI 辅助训练'} · 原局第 ${index} 步`,
    mode: branch.mode === 'free' ? 'ai' : 'guided', fork: {lineId: null, step: index}, cursor: current.moves.length - seed.floor, events,
    assistant: session ? {mode: 'guided', options: session.options, hintUses: session.hintUses} :
      {mode: 'ai', humanColor: branch.humanColor, difficulty: branch.difficulty}};
  if (current.phase === 'scoring') line.draft = {step: line.cursor, scoring: match!.scoring};
  return line;
}

export async function openReviewRecord(port:StoragePort,game:GameState,humanColor:Color,title:string,cursor:number):Promise<ReviewRecord> {
  const restored=rulesEngine.historyPrefix(game, game.moves.length);
  if(!restored.ok||restored.value.mode!=='full-game'||!step(cursor,game.moves.length))throw Error('原棋谱或复盘位置未通过验证。');
  const id=`REVIEW-${sourceKey(game)}`;
  const key = prefix + id;
  const readExisting = () => {
    const saved=loadReviewRecord(port,id);
    if(saved.game.id!==game.id||JSON.stringify(saved.game.moves)!==JSON.stringify(game.moves)||JSON.stringify(saved.game.setup)!==JSON.stringify(game.setup)||saved.game.komi!==game.komi)throw Error('复盘索引冲突，原记录保留。');
    return {...saved, humanColor, cursor, activeId: null};
  };
  if(port.getItem(key)!==null)return readExisting();
  const record:ReviewRecord={schemaVersion:1,id,revision:1,rulesetId:'GO-CLUB-AREA-1',kind:'GameReview',title,game:restored.value,humanColor,cursor,branches:[]};
  if(port.setItemIfCurrent){
    if(!await port.setItemIfCurrent(key,null,reviewJson(record)))return readExisting();
  }else saveReviewRecord(port,record);
  return record;
}

/** All writes stay in the branch namespace, including embedded AI/Guided autosaves. */
export function branchStoragePort(port:StoragePort,id:string):StoragePort {
  if(!lineIdPattern.test(id))throw Error('分支编号无效。');
  const key=(k:string)=>`${prefix}${id}:${k}`;
  return {getItem:k=>port.getItem(key(k)),setItem:(k,v)=>port.setItem(key(k),v),removeItem:k=>port.removeItem(key(k))};
}
