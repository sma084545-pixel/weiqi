import { useEffect, useMemo, useState } from 'react';
import { displayCoord } from '../../core/coordinates';
import { browserStoragePort } from '../../core/unified-persistence';
import { rulesEngine, RULE_ERROR_ZH, type GameState, type Coord, type BoardMarker } from '../../core/rules';
import { snapshotAt, type ReviewRecord } from '../game-review/model';
import { loadReviewRecord, reviewIdPattern, reviewLibrary } from '../game-review/storage';
import { observeMove } from '../guided-play/analyzer';
import {
  inspectTactics,
  sampleComment,
  type EngineSample,
  type TacticalReport,
} from '../game-review/analysis';
import { validateAnalysisResponse } from '../katago-review/client';
import { nameOf, step } from './rules';
import { describe, library } from './study';
import { useKataGoReview } from '../katago-review/useKataGoReview';
import { analysisOrigin } from '../katago-review/config';
import { StudyBoard, StudioHead, useEntry } from './shared';

type Card = {
  source: string;
  index: number;
  question: string;
  reflection: string;
  done: boolean;
  line?: string[];
};
const validCard = (c: Card) =>
  c &&
  typeof c.source === 'string' &&
  reviewIdPattern.test(c.source) &&
  Number.isSafeInteger(c.index) &&
  c.index >= 0 &&
  typeof c.question === 'string' &&
  typeof c.reflection === 'string' &&
  typeof c.done === 'boolean' &&
  (c.line === undefined ||
    (Array.isArray(c.line) &&
      c.line.every((s) => typeof s === 'string' && /^[A-HJ-T]([1-9]|1[0-9])$/.test(s))));
export const notebookLink = (source: string, index: number) =>
  '#/learn/notebook?source=' + source + '&step=' + index;
export function Notebook({ query }: { query: string }) {
  const [cards, save, issue] = useEntry<Card[]>(
    'REPLAY-QUESTIONS',
    [],
    (v) =>
      Array.isArray(v) &&
      v.every(validCard) &&
      new Set(v.map((c: Card) => notebookLink(c.source, c.index))).size === v.length,
    'full-game',
  );
  const port = useMemo(() => browserStoragePort(), []);
  const entries = useMemo(() => reviewLibrary(port), [port]);
  const params = new URLSearchParams(query);
  const source = params.get('source') ?? '';
  const index = Number(params.get('step') ?? '0');
  const opened = useMemo(() => {
    if (!source) return null;
    try {
      return loadReviewRecord(port, source);
    } catch {
      return null;
    }
  }, [port, source]);
  const [remove, confirm] = useState('');
  const matching = cards.find((c) => c.source === source && c.index === index);
  const valid = opened && Number.isInteger(index) && index >= 0 && opened.game.moves[index]?.type === 'place';
  return (
    <section className="studio">
      <StudioHead title="复盘训练本" section="本机棋谱　/　自主分析">
        <p>用原谱出一道题，先自己重下，再看对手应手和引擎分析。所有练习只保存在本机，原谱保持不变。</p>
      </StudioHead>
      <div className="study-tools">
        <label>
          选择原局　
          <select
            value={source}
            onChange={(e) => {
              const id = e.currentTarget.value;
              window.location.hash = id ? notebookLink(id, 0) : '#/learn/notebook';
            }}
          >
            <option value="">我的训练卡</option>
            {entries.map((e) => (
              <option value={e.id} key={e.id}>
                {e.title} · {e.size} 路
              </option>
            ))}
          </select>
        </label>
        <a href="#/play/review">棋谱库</a>
        <a href="#/learn/games">从精讲谱开始</a>
        <a href="#/challenges?review=mistakes">题库错题本</a>
      </div>
      {issue && <p role="alert">{issue}</p>}
      {source && !opened && <p role="alert">原局缺失或未通过重放，请先恢复本机棋谱备份。</p>}
      {opened && <Source key={source} record={opened} index={index} />}
      {valid && (
        <Challenge
          key={source + '-' + index}
          record={opened}
          index={index}
          card={matching}
          commit={(card) => save([card, ...cards.filter((c) => c.index !== index || c.source !== source)])}
        />
      )}
      <section>
        <h2>我的训练卡 · {cards.length}</h2>
        {!cards.length && (
          <p>
            在上方选择一盘棋和一步落子，写下疑问即可收藏。还没有棋谱时，可以从精讲谱选择「存入本机棋谱库并复盘」。
          </p>
        )}
        {cards.map((c, i) => (
          <div className="study-tools" key={notebookLink(c.source, c.index)}>
            <a href={notebookLink(c.source, c.index)}>
              {entries.find((e) => e.id === c.source)?.title ?? '找不到原局'} · 第 {c.index + 1} 步前
            </a>
            <span>{c.question || '换一种走法，对方会怎样应？'}</span>
            <button onClick={() => save(cards.map((q, j) => (j === i ? { ...q, done: !q.done } : q)))}>
              {c.done ? '已回练 · 再练一次' : '标记已回练'}
            </button>
            {remove === notebookLink(c.source, c.index) ? (
              <>
                <button
                  onClick={() => {
                    confirm('');
                    if (save(cards.filter((_, j) => j !== i)) && c === matching)
                      window.location.hash = '#/learn/notebook';
                  }}
                >
                  确认移除这张卡
                </button>
                <button onClick={() => confirm('')}>取消</button>
              </>
            ) : (
              <button onClick={() => confirm(notebookLink(c.source, c.index))}>移除</button>
            )}
          </div>
        ))}
      </section>
    </section>
  );
}
function Source({ record, index }: { record: ReviewRecord; index: number }) {
  const [moments, show] = useState<TacticalReport | null>(null);
  const g = record.game;
  const [color, setColor] = useState(record.humanColor);
  useEffect(() => {
    const ctrl = new AbortController();
    show(null);
    void inspectTactics(g, color, ctrl.signal)
      .then((v) => {
        if (!ctrl.signal.aborted) show(v);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [g, color]);
  const placements = g.moves.flatMap((e, i) => (e.type === 'place' ? [i] : []));
  return (
    <div>
      <div className="study-tools">
        <label>
          落子前的局面　
          <select
            value={placements.includes(index) ? index : ''}
            onChange={(e) => {
              window.location.hash = notebookLink(record.id, +e.target.value);
            }}
          >
            <option disabled value="">
              选择一步
            </option>
            {placements.map((n) => (
              <option key={n} value={n}>
                第 {n + 1} 步前 · {nameOf(g.undoStack[n].toPlay)}走
              </option>
            ))}
          </select>
        </label>
        <a href={'#/play/review/' + record.id}>回原谱推演</a>
      </div>
      <div className="study-row">
        <b>局部变化</b>
        {(['B', 'W'] as const).map((c) => (
          <button key={c} aria-pressed={c === color} onClick={() => setColor(c)}>
            找{nameOf(c)}棋
          </button>
        ))}
        {moments?.moments.map((m) => (
          <a key={m.index} href={notebookLink(record.id, m.beforeIndex)}>
            第 {m.index} 步{m.kind === 'risk' ? ' · 留意气紧' : ''}
          </a>
        ))}
        {moments && !moments.moments.length && <span>没有明显战术节点，可自选一步。</span>}
      </div>
      {!placements.length && <p>这份原谱里没有棋盘落子。</p>}
    </div>
  );
}
function cached(record: ReviewRecord): EngineSample[] {
  const g = record.game;
  try {
    const data = JSON.parse(
      browserStoragePort().getItem(
        'go-club:full-game:review:' + record.id + ':analysis:' + record.humanColor,
      ) ?? 'null',
    );
    if (
      data?.sourceId !== record.id ||
      data.schemaVersion !== 1 ||
      data.rulesetId !== 'GO-CLUB-AREA-1' ||
      !Array.isArray(data.samples) ||
      data.samples.length > 4
    )
      return [];
    return data.samples.map((s: EngineSample) => {
      if (!Number.isInteger(s.index) || s.index < 0 || s.index > g.moves.length) throw Error();
      return {
        index: s.index,
        result: validateAnalysisResponse(
          s.result,
          s.result.positionId,
          g.size,
          (g.undoStack[s.index] ?? g).toPlay,
        ),
      };
    });
  } catch {
    return [];
  }
}
function Challenge({
  record,
  index,
  card,
  commit,
}: {
  record: ReviewRecord;
  index: number;
  card?: Card;
  commit: (c: Card) => boolean;
}) {
  const g = record.game,
    actor = g.undoStack[index].toPlay;
  const original = useMemo(() => snapshotAt(g, index), [g, index]);
  const [trial, setTrial] = useState(original),
    [issue, setIssue] = useState('');
  const [level, setLevel] = useState(0),
    [seen, setSeen] = useState(false);
  const [question, ask] = useState(card?.question ?? ''),
    [reflection, note] = useState(card?.reflection ?? '');
  const [message, notify] = useState('');
  const [view, setView] = useState<'trial' | 'record' | 'reply' | 'engine'>('trial');
  const raw = g.moves[index],
    after = g.undoStack[index + 1] ?? g;
  const observation = observeMove(original, after, raw, ['liberties', 'connection', 'atari']);
  const samples = useMemo(() => cached(record), [record]);
  // A saved teaching record may end with two passes or at the historical final move.
  // Only the verified published line or a finished game is eligible for new analysis.
  const lesson = useMemo(
    () =>
      library.some(
        (l) =>
          g.id === 'GAME-' + l.id &&
          l.size === g.size &&
          l.moves.length === g.moves.length &&
          g.moves.every((m, k) =>
            m.type === 'place'
              ? displayCoord(m.at, g.size) === l.moves[k]
              : m.type === 'pass' && l.moves[k] === 'pass',
          ),
      ),
    [g],
  );
  const origin = analysisOrigin();
  const canAnalyze = lesson || g.phase === 'finished';
  const manual = useKataGoReview(
    original,
    index,
    seen && canAnalyze,
    origin,
    undefined,
    'training-' + record.id,
  );
  const engine = manual.result ?? samples.find((s) => s.index === index)?.result;
  const suggestion = engine?.candidates.slice().sort((a, b) => a.order - b.order)[0];
  const label = suggestion?.move.type === 'place' ? displayCoord(suggestion.move.at, g.size) : 'pass';
  const reference = useMemo(() => {
    if (!suggestion) return null;
    try {
      return step(original, label).nextState;
    } catch {
      return null;
    }
  }, [original, suggestion, label]);
  const sequence = useMemo(() => {
    if (!reference || !suggestion) return [];
    const list = [reference];
    const labels = suggestion.pv
      .slice(0, 6)
      .map((m) => (m.type === 'place' ? displayCoord(m.at, g.size) : 'pass'));
    if (labels[0] !== label) return list;
    for (const m of labels.slice(1)) {
      try {
        list.push(step(list[list.length - 1], m).nextState);
      } catch {
        break;
      }
    }
    return list;
  }, [reference, suggestion, g.size, label]);
  const [offset, setOffset] = useState(0);
  const pos = Math.min(offset, Math.max(0, sequence.length - 1));
  const next = g.moves[index + 1];
  const compare = sampleComment(
    { index: index + 1, beforeIndex: index, actor, kind: 'question', text: '', title: '' },
    samples,
  );
  const board =
    view === 'record'
      ? after
      : view === 'reply'
        ? (g.undoStack[index + 2] ?? g)
        : view === 'engine' && reference
          ? sequence[pos]
          : trial;
  const marks: BoardMarker[] =
    board.lastMove?.type === 'place' ? [{ at: board.lastMove.at, markerId: 'last', kind: 'last-move' }] : [];
  function tryAt(at: Coord) {
    const result = rulesEngine.tryMove(trial, { type: 'place', at, color: trial.toPlay });
    if (!result.ok) {
      setIssue(RULE_ERROR_ZH[result.error.code]);
      return;
    }
    setIssue('');
    setTrial(result.value.nextState);
    notify('');
  }
  function recall() {
    if (!card?.line?.length) return;
    try {
      const line = card.line.reduce((g, m) => step(g, m).nextState, original);
      setTrial(line);
      setView('trial');
      setIssue('');
      notify('已按原谱历史重放。用「退一手」检查每一步。');
    } catch {
      setIssue('这条试下与原局不符，已保留原卡。');
    }
  }
  function store() {
    const played = trial.moves
      .slice(index)
      .flatMap((m) => (m.type === 'place' ? [displayCoord(m.at, g.size)] : []));
    const line = played.length ? played : card?.line;
    const ok = commit({ source: record.id, index, question, reflection, line, done: card?.done ?? false });
    notify(ok ? '训练卡已更新。' : '训练卡尚未写入本机，请保留输入内容。');
  }
  const imagined = trial.moves[index];
  const alt = imagined
    ? observeMove(original, trial.undoStack[index + 1] ?? trial, imagined, [
        'liberties',
        'connection',
        'atari',
      ])
    : null;
  return (
    <section className="study-split">
      <div>
        <StudyBoard
          frame={board}
          label={'第 ' + (index + 1) + ' 步之前的复盘练习'}
          markers={marks}
          choose={view === 'trial' ? tryAt : undefined}
        />
        <div className="study-row">
          <button
            disabled={trial === original}
            onClick={() => {
              setView('trial');
              setIssue('');
              setTrial(
                trial.moves.length === index + 1 ? original : snapshotAt(trial, trial.moves.length - 1),
              );
            }}
          >
            退一手
          </button>
          <button
            onClick={() => {
              setTrial(original);
              setSeen(false);
              setLevel(0);
              setOffset(0);
              setView('trial');
              setIssue('');
            }}
          >
            隐藏原谱再试
          </button>
          {card?.line?.length && trial === original ? (
            <button onClick={recall}>重放上次试下 · {card.line.length} 手</button>
          ) : null}
        </div>
        <p role="status">
          {view === 'trial'
            ? trial === original
              ? '从这里选择下一手。'
              : describe(trial, trial.moves.length)
            : view === 'engine' && reference
              ? '候选变化 · ' + describe(sequence[pos], index + pos + 1)
              : describe(g, index + (view === 'record' ? 1 : 2))}
        </p>
        {view === 'engine' && reference && (
          <div className="study-row">
            <button disabled={pos === 0} onClick={() => setOffset(pos - 1)}>
              上一步
            </button>
            {pos + 1} / {sequence.length}
            <button disabled={pos + 1 >= sequence.length} onClick={() => setOffset(pos + 1)}>
              下一步
            </button>
          </div>
        )}
        {issue && <p role="alert">{issue}</p>}
      </div>
      <div className="study-body">
        <h2>
          第 {index + 1} 步前 · {nameOf(actor)}走
        </h2>
        <label>
          先提出一个疑问
          <textarea
            maxLength={400}
            value={question}
            onChange={(e) => {
              ask(e.target.value);
              notify('');
            }}
            placeholder="哪块棋最急？如果我不理，对方会怎样走？"
          />
        </label>
        <p>
          点棋盘交替试走，沿用原局到此处的全部历史。保存训练卡会记下问题、心得和你的试下。重新试下并保存会替换上一条变化，只改文字时保留原来的手顺。
        </p>
        <div className="study-row">
          <button
            className="study-main"
            onClick={() => {
              setSeen(true);
              setView('record');
              setIssue('');
            }}
          >
            对照原谱
          </button>
          <button onClick={store}>{card ? '更新训练卡' : '加入训练本'}</button>
        </div>
        {seen && (
          <>
            <div className="study-row">
              {(['trial', 'record', 'reply', 'engine'] as const).map((k, i) =>
                (k === 'reply' && next?.type !== 'place' && next?.type !== 'pass') ||
                (k === 'engine' && !reference) ? null : (
                  <button
                    key={k}
                    aria-pressed={view === k}
                    onClick={() => {
                      setView(k);
                      setOffset(0);
                      setIssue('');
                    }}
                  >
                    {['我的变化', '原谱一手', '对手实战回应', '引擎首选'][i]}
                  </button>
                ),
              )}
            </div>
            <div className="study-row">
              {['入门 · 数气', '进阶 · 取舍', '深入 · 变化'].map((x, i) => (
                <button key={x} aria-pressed={level === i} onClick={() => setLevel(i)}>
                  {x}
                </button>
              ))}
            </div>
            <div className="study-note">
              {level === 0 ? (
                <>
                  <b>{describe(g, index + 1)}</b>
                  <p>{observation?.text}</p>
                  {alt && <p>你的第一手 · {describe(trial, index + 1)}</p>}
                </>
              ) : level === 1 ? (
                <>
                  <b>{observation?.question}</b>
                  <p>{next ? '实战后续 · ' + describe(g, index + 2) : '原谱到此为止。'}</p>
                  <p>{alt ? '试下后 · ' + alt.text : '先回到「我的变化」，走出你的想法。'}</p>
                  <p>比较双方新增的气与弃掉的棋。若对手拒绝应手，下一步可以兑现什么收益？</p>
                </>
              ) : (
                <>
                  <b>对照候选变化</b>
                  <p>{compare ?? '没有同一模型的前后样本，暂不比较目差。'}</p>
                  {reference && engine && suggestion && (
                    <>
                      <p>
                        KataGo · {engine.engine.model} · {manual.result ? '本次分析' : '本机已保存的抽样'} ·{' '}
                        {engine.visits} 次访问
                      </p>
                      <p>{describe(reference, index + 1)} 从推荐着开始的预测变化可逐手播放，最多显示六手。</p>
                      <button
                        onClick={() => {
                          setOffset(0);
                          setView('engine');
                          setIssue('');
                        }}
                      >
                        在棋盘上看候选变化
                      </button>
                    </>
                  )}
                  {!canAnalyze ? (
                    <p>自己的对局结束后才能请求分析。现在可以继续本地试下。</p>
                  ) : !manual.configured ? (
                    <p>此版本未连接分析服务，可以继续本地试下。</p>
                  ) : (
                    <>
                      <small>
                        点下分析后，将向 {origin} 提交到这一步之前的棋谱，不发送问题和心得。结果只在本页展示。
                      </small>
                      {manual.phase === 'loading' ? (
                        <button onClick={manual.cancel}>取消分析</button>
                      ) : (
                        <button
                          onClick={() => {
                            setView('record');
                            setOffset(0);
                            void manual.analyze();
                          }}
                        >
                          {manual.result ? '重新分析此局面' : '请 KataGo 分析此局面'}
                        </button>
                      )}
                      {manual.message && <p role="status">{manual.message}</p>}
                      {manual.result && !reference && <p>本次没有可合法重放的候选着。</p>}
                    </>
                  )}
                  <p>
                    分别为自己和对手各走一手。对比原谱回应，写下分歧从哪里开始。局部提子或目差估计不能直接证明全盘优劣。
                  </p>
                </>
              )}
            </div>
            <label>
              下一盘，我准备改变什么？
              <textarea
                maxLength={800}
                value={reflection}
                onChange={(e) => {
                  note(e.target.value);
                  notify('');
                }}
                placeholder="写下要检查的信号和准备采取的行动。"
              />
            </label>
            <button onClick={store}>保存心得到训练卡</button>
            <a
              href={
                observation?.connections
                  ? '#/learn/connection'
                  : observation?.selfAtari
                    ? '#/learn/liberties'
                    : '#/route/STAGE-29'
              }
            >
              继续练习 ·{' '}
              {observation?.connections ? '连接与切断' : observation?.selfAtari ? '气与自打吃' : '独立复盘'}
            </a>
          </>
        )}
        {message && <p role="status">{message}</p>}
      </div>
    </section>
  );
}
