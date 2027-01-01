import { useMemo, useState } from 'react';
import { browserStoragePort } from '../../core/unified-persistence';
import { rulesEngine, RULE_ERROR_ZH, type Coord, type BoardMarker, type GameState } from '../../core/rules';
import { displayCoord } from '../../core/coordinates';
import { snapshotAt } from '../game-review/model';
import { openReviewRecord } from '../game-review/storage';
import { nameOf } from './rules';
import { library, replay, describe } from './study';
import { StudioHead, StudyBoard, Timeline, useEntry } from './shared';

export function Games({ index }: { index?: number }) {
  if (index !== undefined && library[index]) return <Reader key={index} index={index} />;
  return (
    <section className="studio">
      <StudioHead section="全局研读　/　15 盘" title="棋局精讲">
        <p>
          从任意一手开始，轮流猜下一手，或摆出自己的变化。第一至十二盘由社团教材设定开局，本机引擎续至两停。后三盘只取历史着法，配全新中文讲解。
        </p>
      </StudioHead>
      {['五路 · 先数气，再提子', '九路 · 小棋盘上的方向', '十三路 · 何时转身', '十九路 · 细读名局'].map(
        (title, k) => (
          <section key={title}>
            <h2>{title}</h2>
            <div className="study-cards">
              {library.map((item, i) =>
                item.size !== [5, 9, 13, 19][k] ? null : (
                  <a key={item.id} href={'#/learn/games/' + (i + 1)}>
                    <small>
                      第 {i + 1} 盘 · {item.moves.length} 手 · {item.stops.length} 次停看
                    </small>
                    <strong>{item.title}</strong>
                    <span>{item.task}</span>
                  </a>
                ),
              )}
            </div>
          </section>
        ),
      )}
      <p className="study-links">
        <a href="#/play/review">打开自己的棋谱</a>
        <a href="#/learn/notebook">复盘训练本</a>
      </p>
    </section>
  );
}
function Reader({ index }: { index: number }) {
  const book = library[index],
    max = book.moves.length;
  const game = useMemo(() => replay(index), [index]);
  const [pos, save, error] = useEntry(
    book.id,
    { n: 0 },
    (v) => Number.isInteger(v?.n) && v.n >= 0 && v.n <= max,
  );
  const n = pos.n;
  const [trial, tryLine] = useState<GameState | null>(null),
    [shown, reveal] = useState(false),
    [issue, setIssue] = useState('');
  const cue = book.stops.find((s) => s[0] === n + 1),
    past = book.stops.find((s) => s[0] === n);
  const next = book.stops.find((s) => s[0] > n + 1);
  const frame = trial ?? game.undoStack[n] ?? game;
  const markers: BoardMarker[] =
    frame.lastMove?.type === 'place' ? [{ markerId: 'last', at: frame.lastMove.at, kind: 'last-move' }] : [];
  function go(to: number) {
    save({ n: to });
    tryLine(null);
    setIssue('');
    reveal(false);
  }
  function test(at: Coord) {
    const origin = trial ?? snapshotAt(game, n);
    const t = rulesEngine.tryMove(origin, { type: 'place', color: origin.toPlay, at });
    if (!t.ok) {
      setIssue(RULE_ERROR_ZH[t.error.code]);
      return;
    }
    tryLine(t.value.nextState);
    setIssue('');
  }
  async function store() {
    try {
      const original = await openReviewRecord(browserStoragePort(), game, 'B', book.title, n);
      window.location.hash = '#/play/review/' + original.id;
    } catch (e) {
      setIssue(e instanceof Error ? e.message : '请检查本机存储。');
    }
  }
  const guess = trial?.moves[n];
  return (
    <section className="studio">
      <StudioHead section={'第 ' + (index + 1) + ' 盘　/　' + max + ' 手'} title={book.title}>
        <a href="#/learn/games">全部精讲棋局</a>
      </StudioHead>
      <div className="study-split">
        <div>
          <StudyBoard
            frame={frame}
            label={book.title + ' 第 ' + n + ' 手后'}
            markers={markers}
            choose={frame.phase === 'playing' && n < max ? test : undefined}
          />
          <Timeline n={n} max={max} go={go} label="原谱手数" />
        </div>
        <div className="study-body">
          <details>
            <summary>棋谱来源与教学约定</summary>
            <p>{book.note}</p>
            {book.src && (
              <a href={book.src} rel="noreferrer" target="_blank">
                CWI · 查看原谱 SGF ↗
              </a>
            )}
          </details>
          <div className="study-row" aria-label="精讲节点">
            {book.stops.map(([hand]) => (
              <button key={hand} aria-pressed={n === hand - 1} onClick={() => go(hand - 1)}>
                第 {hand} 手
              </button>
            ))}
          </div>
          <p className="study-fine">
            原谱第 {n} 手后 · {describe(game, n)}
          </p>
          {past && <p className="study-note">{past[2]}</p>}
          {n < max ? (
            <>
              <h2>{nameOf((game.undoStack[n] ?? game).toPlay)}先想一想</h2>
              <p>{cue?.[1] ?? book.task}</p>
              <p className="study-fine">
                点棋盘替双方试下，保留原谱此前的重复局面限制。拖动手数或离开会清除试下。
              </p>
              {trial && (
                <div className="study-note">
                  <b>我的变化 · {trial.moves.length - n} 手</b>
                  <p>{describe(trial, trial.moves.length)}</p>
                  <div className="study-row">
                    <button
                      onClick={() => {
                        tryLine(
                          trial.moves.length === n + 1 ? null : snapshotAt(trial, trial.moves.length - 1),
                        );
                        setIssue('');
                      }}
                    >
                      退一手
                    </button>
                    <button
                      onClick={() => {
                        tryLine(null);
                        setIssue('');
                      }}
                    >
                      回到原图
                    </button>
                  </div>
                </div>
              )}
              <div className="study-row">
                <button className="study-main" onClick={() => reveal(!shown)}>
                  {shown ? '收起原谱' : '查看原谱与思路'}
                </button>
                <button onClick={() => go(next ? next[0] - 1 : max)}>
                  {next ? '下一处停看' : '看到谱末'}
                </button>
              </div>
              {shown && (
                <div className="study-note" role="status">
                  <strong>
                    第 {n + 1} 手 · {describe(game, n + 1)}
                  </strong>
                  {guess?.type === 'place' && (
                    <p>
                      你选了 {displayCoord(guess.at, game.size)}，
                      {displayCoord(guess.at, game.size) === book.moves[n]
                        ? '和原谱相同。'
                        : '与原谱走法不同。先比较下一手的回应，原谱并非唯一答案。'}
                    </p>
                  )}
                  <p>{cue?.[2] ?? '从落子点往外沿同色连通块看，谁获得了新气？下一手会在同一区域回应吗？'}</p>
                  {n + 1 < max && <p>接下来 · {describe(game, n + 2)}</p>}
                  <button onClick={() => go(n + 1)}>把这手摆到原图</button>
                </div>
              )}
            </>
          ) : (
            <div className="study-note">
              <b>到达谱末</b>
              <p>{book.note}</p>
              <p>{book.task}</p>
            </div>
          )}
          <div className="study-row">
            <button onClick={store}>存入本机棋谱库并复盘</button>
            {index < 14 && <a href={'#/learn/games/' + (index + 2)}>下一盘 →</a>}
          </div>
          {(issue || error) && <p role="alert">{issue || error}</p>}
        </div>
      </div>
    </section>
  );
}
