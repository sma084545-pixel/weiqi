import {useCallback, useEffect, useId, useMemo, useRef, useState} from 'react';
import type {Color, Coord, StoneValue} from '../../core/content.generated';
import type {AiDifficulty} from '../../core/analysis/ai-contract';
import type {StoragePort} from '../../core/persistence';
import {displayCoord} from '../../core/coordinates';
import {Board} from '../../components/Board';
import {GameTimeline} from '../../components/GameTimeline';
import {createGameHistory} from '../../core/game-history';
import {RULE_ERROR_ZH, type BoardMarker} from '../../core/rules';
import {AiGame} from '../ai-game/AiGame';
import {GuidedPlay} from '../guided-play/GuidedPlay';
import type {GuidedSession} from '../guided-play/types';
import {ConfirmDialog, ScoreDetails} from '../full-game/FullGame';
import {
  confirmScoreFor, passTurn, playAt, resignGame, restoreFullGame, resumeDisputedPlay,
  scorePreview, toggleDeadGroup, type FullGameMatch, type FullGameFlowResult,
} from '../full-game/model';
import {useKataGoReview} from '../katago-review/useKataGoReview';
import {KataGoReview} from '../katago-review/KataGoReview';
import {analysisOrigin} from '../katago-review/config';
import type {ReviewRecord} from './model';
import {commitReviewRecord} from './storage';
import {useWholeGameReview} from './useWholeGameReview';
import {ContinuationDialog} from './ContinuationDialog';
import {notebookLink} from '../studio/Notebook';
import {OriginalReviewReport} from './OriginalReviewReport';
import {VariationList} from './VariationList';
import type {OnlineReviewContinuation} from '../online-game/RoomContinuation';
import {
  appendVariationEvents, attachVariation, lineById, lineLength, modeLabels, newVariation, replaceVariation,
  resumableVariation, reviewLines, reviewPath, shownGame, variationSubtree, type AssistantSettings, type ContinuationMode,
  type PlayVariation, type ReviewPath, type ReviewPoint,
} from './variations';
import './ReviewWorkspace.css';

const colorName = (color: Color) => color === 'B' ? '黑方' : '白方';
const flowMessage = (result: Extract<FullGameFlowResult, {ok:false}>) =>
  RULE_ERROR_ZH[result.error.code as keyof typeof RULE_ERROR_ZH] ?? '当前操作未完成，请检查阶段和确认顺序。';

function matchAt(path: Extract<ReviewPath, {kind: 'game'}>, line: PlayVariation, resume = false): FullGameMatch {
  const game = resume ? resumableVariation(path, line.cursor) : shownGame(path, line.cursor);
  const restored = restoreFullGame(game);
  if (!restored.ok) throw Error(flowMessage(restored));
  return line.draft?.step === line.cursor && game.phase === 'scoring'
    ? {...restored.value, scoring: line.draft.scoring}
    : restored.value;
}

export function ReviewWorkspace({initialRecord, initialTab, initialDifficulty = 'standard', port, openChoice = false, online}: {
  initialRecord: ReviewRecord;
  initialTab: 'overview' | 'continue';
  initialDifficulty?: AiDifficulty;
  port: StoragePort;
  openChoice?: boolean;
  online?: OnlineReviewContinuation;
}) {
  const [record, setRecord] = useState(initialRecord);
  const latest = useRef(record);
  const writing = useRef(false);
  const [saving, setSaving] = useState(false);
  const queuedMatch = useRef<{match: FullGameMatch; assistant?: AssistantSettings} | null>(null);
  const [unsavedAssistant, setUnsavedAssistant] = useState<{match: FullGameMatch; assistant?: AssistantSettings} | null>(null);
  const [browsing, setBrowsing] = useState<ReviewPoint | null>(null);
  const [issue, setIssue] = useState('');
  const [showReport, setShowReport] = useState(initialTab === 'overview');
  const [choice, setChoice] = useState<ContinuationMode | null>(openChoice ? 'pair' : null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [paint, setPaint] = useState<StoneValue>('B');
  const [confirm, setConfirm] = useState<'delete' | 'resign' | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  const active = lineById(record, record.activeId ?? null);
  const point: ReviewPoint = browsing ?? {lineId: active?.id ?? null, step: active?.cursor ?? record.cursor};
  const loaded = useMemo(() => {
    try { return {path: reviewPath(record, active?.id ?? null), error: ''}; }
    catch (error) { return {path: reviewPath(record, null), error: error instanceof Error ? error.message : '变化读取失败。'}; }
  }, [record, active?.id]);
  const {path} = loaded;
  const game = path.kind === 'game' ? path.game : null;
  const absolute = path.kind === 'game' ? (loaded.error ? record.cursor : path.floor + point.step) : point.step;
  const frames = useMemo(() => game ? createGameHistory(game) : [], [game]);
  const frame = frames[absolute];
  const selected = useMemo(() => path.kind === 'game' && active && !loaded.error ? shownGame(path, point.step) : null,
    [path, active?.id, point.step, loaded.error]);
  const selectedPhase = selected?.phase ?? frame?.phase;
  const setup = active?.mode === 'setup' && path.kind === 'setup';
  const phaseForTurn = setup ? 'setup' : selectedPhase;
  const nextColor = path.kind === 'setup' ? path.toPlay : frame.toPlay;
  const label = active?.name ?? '原始棋谱主线';
  const canEdit = !loaded.error && !assistantOpen && !saving;
  const board = path.kind === 'setup' ? path.frames[point.step] : frame.board;
  const size = record.game.size;
  const max = active && !loaded.error ? lineLength(active) : record.game.moves.length;
  const hands = useMemo(() => {
    const counts = [0];
    for (const event of game?.moves ?? []) counts.push(counts.at(-1)! + Number(event.type === 'place' || event.type === 'pass'));
    return counts;
  }, [game]);
  const localLine = useMemo(() => active && (active.mode === 'variation' || active.mode === 'pair')
    ? {...active, cursor: point.step} : null, [active, point.step]);
  const match = useMemo(() => localLine && path.kind === 'game' && !loaded.error ? matchAt(path, localLine) : null,
    [path, localLine, loaded.error]);
  const preview = match?.game?.phase === 'scoring' ? scorePreview(match) : null;
  const showOriginalAnalysis = showReport && !active && !assistantOpen;
  const whole = useWholeGameReview(record, port, analysisOrigin(), showOriginalAnalysis);
  const manual = useKataGoReview(game, absolute, !assistantOpen && !loaded.error &&
    (active ? path.kind === 'game' : showOriginalAnalysis && whole.phase !== 'engine'),
    analysisOrigin(), undefined, active?.id);
  const markers: BoardMarker[] = setup ? [] : [
    ...(frame?.markers ?? []), ...manual.markers,
    ...(match?.game?.phase === 'scoring' ? match.scoring.deadStones.map((at, i) =>
      ({markerId: `review-dead-${i}`, kind: 'target' as const, at, label: '待确认死子'})) : []),
  ];

  const commit = useCallback(async (next: ReviewRecord, clearBrowsing = true) => {
    if (writing.current || next.revision !== latest.current.revision) return false;
    writing.current = true;
    setSaving(true);
    const previous = latest.current;
    try {
      const revision = {...next, revision: previous.revision + 1};
      await commitReviewRecord(port, revision, previous.revision);
      latest.current = revision;
      setRecord(revision);
      if (clearBrowsing) setBrowsing(null);
      setIssue('');
      return true;
    } catch (error) {
      setIssue(error instanceof Error ? error.message : '本机保存失败，请先保留页面。');
      return false;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }, [port]);

  const focusBoard = () => requestAnimationFrame(() => {
    heading.current?.focus({preventScroll: true});
    heading.current?.scrollIntoView({block: 'nearest'});
  });
  const moveCursor = (step: number) => {
    setBrowsing(previous => previous?.lineId === point.lineId && previous.step === step
      ? previous : {lineId: point.lineId, step});
  };
  const saveCursor = (step: number) => {
    const current = latest.current;
    const line = lineById(current, current.activeId ?? null);
    if ((line?.id ?? null) !== point.lineId) return;
    if (line && line.cursor !== step) void commit(replaceVariation(current, {...line, cursor: step}), false);
    else if (!line && current.cursor !== step) void commit({...current, cursor: step}, false);
  };
  const selectLine = (id: string | null, at?: number) => {
    if (writing.current || unsavedAssistant) return;
    setAssistantOpen(false);
    setRenaming(false);
    setConfirm(null);
    const current = latest.current;
    const line = lineById(current, id);
    if (id === null && !active && at === undefined) return;
    if (id === null) void commit({...current, activeId: null, cursor: at ?? current.cursor});
    else if (line && (id !== active?.id || at !== undefined || assistantOpen)) {
      void commit(replaceVariation(current, at === undefined ? line : {...line, cursor: at}));
    }
  };
  const returnToOriginal = () => {
    let root = active;
    while (root?.fork.lineId) root = lineById(record, root.fork.lineId);
    selectLine(null, root?.fork.step);
    focusBoard();
  };
  const openRename = () => {
    setName(active?.name ?? '');
    setRenaming(true);
  };
  const rename = async () => {
    const next = name.trim();
    if (!active || !next) { setIssue('请输入变化名称。'); return; }
    if (await commit(replaceVariation(latest.current, {...active, name: next}))) setRenaming(false);
  };
  const deleteBranch = async () => {
    if (!active) return;
    const current = latest.current;
    const ids = variationSubtree(current, active.id);
    const next = {...current, activeId: active.fork.lineId, variations: reviewLines(current).filter(line => !ids.has(line.id))};
    const parent = lineById(next, active.fork.lineId);
    if (await commit(parent ? replaceVariation(next, {...parent, cursor: active.fork.step}) : {...next, cursor: active.fork.step})) {
      setAssistantOpen(false);
      setConfirm(null);
      focusBoard();
    }
  };

  const start = async (mode: ContinuationMode | 'setup' | 'online', assistant?: AssistantSettings, setupTurn?: Color) => {
    try {
      if(mode==='online'){
        if(path.kind==='game'&&online?.canInvite&&online.invite(shownGame(path,point.step)))setChoice(null);
        return;
      }
      const current = latest.current;
      const line = newVariation(current, point, mode, assistant, setupTurn);
      const source = active ? replaceVariation(current, {...active, cursor: point.step}) : {...current, cursor: point.step};
      if (await commit(attachVariation(source, line))) {
        setChoice(null);
        setAssistantOpen(mode === 'ai' || mode === 'guided');
        if (mode !== 'ai' && mode !== 'guided') focusBoard();
      }
    } catch (error) {
      setIssue(error instanceof Error ? error.message : '无法从这一盘面继续。');
    }
  };

  const rememberMatch = useCallback((next: FullGameMatch, assistant?: AssistantSettings) => {
    if (writing.current) {
      queuedMatch.current = {match: next, assistant};
      return;
    }
    const current = latest.current;
    const line = lineById(current, current.activeId ?? null);
    if (!line || line.mode === 'setup' || !next.game) return;
    try {
      const updated = appendVariationEvents(current, line, next.game);
      const target = lineById(updated, updated.activeId!) as PlayVariation;
      const draft = next.game.phase === 'scoring' ? {step: target.cursor, scoring: next.scoring}
        : target.draft?.step === target.cursor ? undefined : target.draft;
      const persisted: PlayVariation = {...target, draft, assistant: assistant ?? target.assistant};
      if (JSON.stringify(persisted) !== JSON.stringify(line)) {
        void commit(replaceVariation(updated, persisted)).then(saved => {
          if (line.assistant) setUnsavedAssistant(saved ? null : {match: next, assistant});
        });
      }
    } catch (error) {
      setIssue(error instanceof Error ? error.message : '续弈保存失败。');
      if (line.assistant) setUnsavedAssistant({match: next, assistant});
    }
  }, [commit]);
  useEffect(() => {
    if (saving || !queuedMatch.current) return;
    const queued = queuedMatch.current;
    queuedMatch.current = null;
    if (assistantOpen) rememberMatch(queued.match, queued.assistant);
  }, [saving, assistantOpen, rememberMatch]);
  const rememberGuided = useCallback((session: GuidedSession) => {
    rememberMatch(session.match, {mode: 'guided', options: session.options, hintUses: session.hintUses});
  }, [rememberMatch]);

  const play = (at: Coord | null) => {
    if (!canEdit || setup) return;
    try {
      const current = latest.current;
      if (match?.game?.phase === 'playing') {
        const next = at ? playAt(match, at) : passTurn(match);
        if (next.ok) rememberMatch(next.value);
        else setIssue(flowMessage(next));
        return;
      }
      if (localLine && selectedPhase === 'scoring') return;
      const child = newVariation(current, point, 'variation') as PlayVariation;
      const source = active ? replaceVariation(current, {...active, cursor: point.step}) : {...current, cursor: point.step};
      const withChild = attachVariation(source, child);
      const path = reviewPath(withChild, child.id);
      if (path.kind !== 'game') return;
      const startMatch = matchAt(path, child);
      const result = at ? playAt(startMatch, at) : passTurn(startMatch);
      if (result.ok) commit(appendVariationEvents(withChild, child, result.value.game!));
      else setIssue(flowMessage(result));
    } catch (error) {
      setIssue(error instanceof Error ? error.message : '落子未完成。');
    }
  };

  const editBoard = (at: Coord) => {
    if (setup && active.mode === 'setup') {
      if (board[at.row][at.col] === paint) return;
      const current = latest.current;
      const edit = {at, stone: paint};
      if (point.step < active.edits.length) {
        const child = newVariation(current, point, 'setup');
        if (child.mode === 'setup') commit(attachVariation(current, {...child, edits: [edit], cursor: 1}));
      } else commit(replaceVariation(current, {...active, edits: [...active.edits, edit], cursor: point.step + 1}));
    } else if (match?.game?.phase === 'scoring') {
      const outcome = toggleDeadGroup(match, at);
      if (outcome.ok) rememberMatch(outcome.value);
      else setIssue(flowMessage(outcome));
    }
  };
  const applyMatch = (result: FullGameFlowResult) => {
    if (result.ok) rememberMatch(result.value);
    else setIssue(flowMessage(result));
  };
  const mainStep = setup ? `摆棋第 ${point.step} / ${max} 步`
    : `第 ${hands[absolute]} 手${hands[absolute] === absolute ? '' : ` · 对局第 ${absolute} 步`}${active ? ` · 分支 ${point.step} / ${max} 步` : ''}`;
  const mode = setup ? '自由摆棋' : assistantOpen && active ? modeLabels[active.mode]
    : active?.mode === 'pair' ? '双人续弈' : '正常行棋';
  const visibleIssue = issue || loaded.error;

  // Seed the embedded controller once per launch. Its callbacks update the tree without remounting the session.
  const embedded = useRef<{match: FullGameMatch; line: PlayVariation; floor: number} | null>(null);
  useEffect(() => { if (!assistantOpen) embedded.current = null; }, [assistantOpen]);
  if (assistantOpen && !embedded.current && active && active.mode !== 'setup' && path.kind === 'game' && !loaded.error) {
    embedded.current = {match: matchAt(path, {...active, cursor: point.step}, true), line: active, floor: path.floor};
  }
  const session = assistantOpen ? embedded.current : null;

  return <div className="review-content" data-testid="review-workspace" data-source-id={record.id} data-source-moves={record.game.moves.length}>
    {showOriginalAnalysis && <section className="review-overview-intro">
      <h2>本局复盘摘要</h2><p>{whole.report?.summary ?? '先核查气与提子的变化，再比较关键局面。'}</p>
      <button type="button" onClick={() => document.getElementById(titleId)?.scrollIntoView({block: 'start'})}>查看关键手与学习建议 ↓</button>
    </section>}
    <div className="review-grid">
      <section className="review-board" aria-label="交互式复盘棋盘">
        <h2 ref={heading} tabIndex={-1}>{label}</h2>
        {!session && <>
          <p className="review-position" role="status" data-testid="review-position" data-index={absolute} data-phase={phaseForTurn} data-turn={setup ? '' : nextColor}>
            <strong>{mainStep}</strong><span>{mode}</span>
            <span>{setup ? '执色自选' : selectedPhase === 'scoring' ? '终局确认' : selectedPhase === 'finished' ? '已结束' : `轮到${colorName(nextColor)}`}</span>
          </p>
          {active?.mode === 'pair' && <p>两位玩家在同一设备轮流落子，停手后共同确认终局。</p>}
          <Board size={size} board={board} label={`${label}，${mainStep}，${mode}`}
            mode={!canEdit ? 'readonly' : setup || match?.game?.phase === 'scoring' ? 'mark' : 'play'}
            selected={null} onSelect={editBoard} onPlay={play} showCoordinates zoom={.75} markers={markers}/>
          <GameTimeline max={max} value={Math.min(point.step, max)} onChange={moveCursor} onCommit={saveCursor}
            title={setup ? '摆棋记录' : frame.title} description={setup ? '可放黑子、白子或移除已有棋子。' : frame.description}
            startLabel={active ? '返回分支起点' : '回到开局'} latestLabel={active ? '跳到分支末尾' : '跳到主线末尾'}
            positionLabel={setup ? '摆棋记录' : '当前所选局面'} disabled={!!loaded.error}
            help="拖动或用方向键切换局面。从历史节点下新手会保存另一条变化。"/>
          {!active && !loaded.error && record.game.moves[point.step]?.type==='place' && <a className="study-direct" href={notebookLink(record.id,point.step)}>把当前局面做成训练卡 →</a>}
          <div className="review-buttons" aria-label="复盘操作">
            <button type="button" aria-pressed={setup} disabled={!canEdit} onClick={() => setup ? selectLine(active.fork.lineId, active.fork.step) : start('setup')}>{setup ? '退出自由摆棋' : '自由摆棋'}</button>
            <button type="button" disabled={!canEdit} onClick={() => setup ? setChoice('variation') : start('variation')}>创建变化</button>
            <button type="button" className="primary-action" disabled={!canEdit} onClick={() => setChoice('pair')}>从当前盘面继续</button>
            <button type="button" disabled={!active || point.step === 0 || !canEdit} onClick={() => {moveCursor(point.step - 1);saveCursor(point.step - 1);}}>{setup ? '撤销摆棋' : '悔棋'}</button>
            <button type="button" disabled={!active || point.step >= max || !canEdit} onClick={() => {moveCursor(point.step + 1);saveCursor(point.step + 1);}}>重做</button>
            {active && <button type="button" onClick={returnToOriginal}>返回主线</button>}
          </div>
          {online?.panel}
          {setup && <div className="review-buttons" role="group" aria-label="摆棋工具">
            {([['B', '放黑子'], ['W', '放白子'], [null, '移除棋子']] as const).map(([stone, text]) =>
              <button type="button" key={text} aria-pressed={paint === stone} onClick={() => setPaint(stone)}>{text}</button>)}
          </div>}
          {!setup && !loaded.error && selectedPhase === 'playing' && <div className="review-buttons">
            <button type="button" onClick={() => play(null)}>停一手</button>
            {localLine?.mode === 'pair' && <button type="button" onClick={() => setConfirm('resign')}>当前一方认输</button>}
          </div>}
          {match?.game?.phase === 'scoring' && <section className="review-scoring">
            <h3>双方确认终局</h3><p>点击棋子标记整块死子，再依次确认同一份清单。</p>
            {preview?.ok && <p>面积计分预览 · 黑 {preview.value.blackTotal} · 白 {preview.value.whiteTotal} · 中立 {preview.value.neutralPoints.length}</p>}
            {preview?.ok && preview.value.neutralPoints.length > 0 && <details>
              <summary>查看中立点</summary><p>{preview.value.neutralPoints.map(at => displayCoord(at, size)).join('、')}</p>
            </details>}
            <div className="review-buttons">
              {match.scoring.confirmedBy.length === 0
                ? <button type="button" onClick={() => applyMatch(confirmScoreFor(match, 'B'))}>黑方确认计分</button>
                : <button type="button" onClick={() => applyMatch(confirmScoreFor(match, 'W'))}>白方确认计分</button>}
              <button type="button" onClick={() => applyMatch(resumeDisputedPlay(match, 'B'))}>黑方有争议，恢复续弈</button>
              <button type="button" onClick={() => applyMatch(resumeDisputedPlay(match, 'W'))}>白方有争议，恢复续弈</button>
            </div>
          </section>}
          {selected?.phase === 'finished' && <section className="review-scoring">
            <h3>{active?.mode === 'pair' ? '双人续弈已结束' : '当前变化已结束'}</h3>
            {selected.result?.reason === 'area' && <ScoreDetails score={selected.result.score} captures={selected.captures} final/>}
            {selected.result?.reason === 'resign' && <p>{colorName(selected.result.winner)}获胜。</p>}
            <div className="review-buttons"><button type="button" onClick={returnToOriginal}>保存变化并返回原始棋谱</button></div>
          </section>}
          {active && active.mode !== 'setup' && path.kind === 'game' && !loaded.error && <>
            <p className="review-note">{path.note}</p>
            {active.assistant && <div className="review-buttons"><button type="button" disabled={saving} onClick={() => setAssistantOpen(true)}>进入{modeLabels[active.mode]}</button></div>}
          </>}
        </>}
        {session && <div className="review-buttons">
          <button type="button" className="primary-action" disabled={saving || !!unsavedAssistant} onClick={() => {setAssistantOpen(false);focusBoard();}}>保存变化并返回棋谱</button>
          <button type="button" disabled={saving || !!unsavedAssistant} onClick={returnToOriginal}>返回主线</button>
          {unsavedAssistant && <button type="button" disabled={saving} onClick={() => rememberMatch(unsavedAssistant.match, unsavedAssistant.assistant)}>重试保存变化</button>}
        </div>}
        {!choice && visibleIssue && <p className="review-error" role="alert">{visibleIssue}</p>}
        {saving && <p className="review-note" role="status">正在保存变化…</p>}
      </section>
      <VariationList lines={reviewLines(record)} active={active} onSelect={selectLine} busy={saving || !!unsavedAssistant}
        onRename={openRename} onDelete={() => setConfirm('delete')}
        editor={renaming && <form className="review-rename" onSubmit={event => {event.preventDefault();void rename();}}>
          <label>变化名称<input autoFocus required maxLength={64} value={name} onChange={event => setName(event.target.value)}/></label>
          <button type="submit" disabled={saving}>保存名称</button><button type="button" onClick={() => setRenaming(false)}>取消</button>
        </form>}/>
    </div>
    {record.branches.length > 0 && <p className="review-note">有 {record.branches.length} 条旧分支缺少可重放的续弈记录。可通过本机数据备份保留原文件。</p>}
    <ConfirmDialog open={confirm !== null} focusCancel={confirm === 'delete'} title={confirm === 'delete' ? '删除这条变化？' : '确认当前一方认输？'}
      description={confirm === 'delete' ? `将删除「${label}」及其 ${active ? variationSubtree(record, active.id).size - 1 : 0} 条子变化。` : '认输结算会保存到当前变化。'}
      confirmLabel={confirm === 'delete' ? '确认删除变化' : '确认认输'} onClose={() => setConfirm(null)}
      onConfirm={() => {if (confirm === 'delete') deleteBranch();else if (match) {applyMatch(resignGame(match));setConfirm(null);}}}/>
    {choice && <ContinuationDialog initialMode={choice} humanColor={record.humanColor} difficulty={initialDifficulty}
      nextColor={nextColor} size={size} fromSetup={!!setup} saving={saving} issue={issue}
      online={online&&{enabled:online.canInvite&&path.kind==='game'&&game?.setup.id===record.game.setup.id&&!loaded.error}}
      onClose={() => {setChoice(null);setIssue('');}} onStart={start}/>}
    {session?.line.assistant?.mode === 'ai' && <section className="review-branch">
      <AiGame initial={{match: session.match, options: {humanColor: session.line.assistant.humanColor, difficulty: session.line.assistant.difficulty}}}
        storagePort={port} historyFloor={session.floor} embedded onBranchChange={rememberMatch} branchSaving={saving || !!unsavedAssistant}/>
    </section>}
    {session?.line.assistant?.mode === 'guided' && <section className="review-branch">
      <GuidedPlay initialSession={{schemaVersion: 1, id: `GUIDED-${session.line.id}`, revision: 1, rulesetId: 'GO-CLUB-AREA-1',
        kind: 'GuidedPlaySession', options: session.line.assistant.options, match: session.match, hintUses: session.line.assistant.hintUses,
        parentSessionId: null, historyBranch: {sourceId: record.id, index: session.line.fork.step, startEventCount: session.floor}}}
        storagePort={port} embedded onBranchChange={rememberGuided} branchSaving={saving || !!unsavedAssistant}/>
    </section>}
    {!session && (manual.allowed || (!active && record.game.phase === 'finished')) && <div className="review-report" id={titleId}>
      {!active && record.game.phase === 'finished' && !showReport &&
        <button type="button" onClick={() => setShowReport(true)}>AI 复盘与总结</button>}
      {showOriginalAnalysis && <OriginalReviewReport record={record} review={whole} onJump={step => {moveCursor(step);focusBoard();}}
        onRetry={step => {moveCursor(step);setShowReport(false);focusBoard();}}/>}
      <KataGoReview analysis={manual} size={size} index={absolute} variationName={active?.name}/>
    </div>}
  </div>;
}
