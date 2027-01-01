import { useMemo, useState } from 'react';
import { Board } from '../../components/Board';
import { displayCoord } from '../../core/coordinates';
import {
  getGroup, getLiberties, historyPrefix, redo, undo,
  type BoardMarker, type Coord, type GameState,
} from '../../core/rules';
import { extendedLessons } from './data';
import {
  areaAssumingAlive, colorName, continuations, explainRejection, pathOf, play, point,
  startExample, type Example, type Lesson,
} from './model';
import './ExtendedLesson.css';

type SelfMark = 'learned' | 'practice';
type Props = {
  number: number;
  mark?: SelfMark;
  onMark?: (value: SelfMark | null) => void;
  projector?: boolean;
};

const branchName = (n: number) => ['甲', '乙', '丙'][n] ?? String(n + 1);
const letter = (n: number) => 'ABC'[n] ?? String(n + 1);

function LessonCheck({ lesson }: { lesson: Lesson }) {
  const [question, correct, distractor, reason] = lesson.check;
  const [chosen, setChosen] = useState('');
  const options = lesson.number % 5 < 2 ? [distractor, correct] : [correct, distractor];
  return <section className="ext-check" aria-label="理解自测">
    <p className="ext-label">换一个条件</p>
    <h2>{question}</h2>
    <div className="ext-answers">{options.map((text, i) => <button
      type="button" key={text} aria-pressed={chosen === text} onClick={() => setChosen(text)}>
      <span>{letter(i)}</span>{text}
    </button>)}</div>
    <div aria-live="polite">{chosen && <div className="ext-note">
      <strong>{chosen === correct ? '这个判断有依据。' : '再检查一下这个前提。'}</strong>{reason}
      <button type="button" className="ext-text" onClick={() => setChosen('')}>再答一次</button>
    </div>}</div>
  </section>;
}

function AreaComparison({ state }: { state: GameState }) {
  const score = areaAssumingAlive(state);
  if (!score.ok) return <p role="alert">面积未能核对，请重新摆这一图。</p>;
  const a = score.value;
  return <div className="ext-count">
    <strong>教学试算 · 贴目 0</strong>
    <p>黑 {a.blackStones} 子 ＋ {a.blackTerritory.length} 空 ＝ {a.blackTotal}</p>
    <p>白 {a.whiteStones} 子 ＋ {a.whiteTerritory.length} 空 ＝ {a.whiteTotal}</p>
    <p>黑减白 {a.difference > 0 ? '+' : ''}{a.difference}　中立 {a.neutralPoints.length} 点</p>
    <small>按全体在盘棋子都保留计算。实际对局仍须双方确认死活。</small>
  </div>;
}

function inspectAt(state: GameState, selected: Coord | null) {
  if (!selected) return null;
  const group = getGroup(state.board, selected);
  const liberties = getLiberties(state.board, selected);
  if (!group.ok || !group.value || !liberties.ok) return null;
  return { ...group.value, liberties: liberties.value };
}

function Workshop({ scene, root, projector }: { scene: Example; root: GameState; projector: boolean }) {
  const [state, setState] = useState(root);
  const [replay, setReplay] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [hints, setHints] = useState(0);
  const [showChoices, setShowChoices] = useState(false);
  const [selected, setSelected] = useState<Coord | null>(null);
  const [zoom, setZoom] = useState(0);
  const [view, setView] = useState(0);
  const [seen, setSeen] = useState<number[]>([]);
  const history = pathOf(scene, state);
  const matching = continuations(scene, history);
  const branch = matching[0];
  const done = branch && branch.moves.length === history.length;
  const nextMoves = [...new Set(matching.map(line => line.moves[history.length]).filter(Boolean))];
  const previous = replay === null ? null : historyPrefix(root, replay);
  const visible = previous?.ok ? previous.value : state;
  const last = visible.lastMove;
  const before = visible.undoStack.at(-1);
  const captures = last && before ? visible.captures[last.color] - before.captures[last.color] : 0;
  const stopped = visible.phase !== 'playing';
  const inspected = inspectAt(visible, selected);
  const markers: BoardMarker[] = [];
  if (last?.type === 'place') markers.push({ markerId: 'last', kind: 'last-move', at: last.at });
  if (inspected) {
    inspected.stones.forEach((at, i) => markers.push({ markerId: 'group' + i, kind: 'group', at }));
    inspected.liberties.forEach((at, i) => markers.push({ markerId: 'liberty' + i, kind: 'liberty', at }));
  } else if (showChoices && replay === null) {
    nextMoves.forEach((m, i) => {
      if (m !== '停') markers.push({
        markerId: 'try' + i, kind: 'candidate', at: point(m, visible.size), text: letter(i), label: '候选 ' + letter(i),
      });
    });
  }
  function update(s: GameState) {
    setState(s);
    setSelected(null);
    setNotice('');
    setReplay(null);
    const path = pathOf(scene, s);
    const finish = continuations(scene, path).find(b => b.moves.length === path.length);
    if (finish) {
      const index = scene.lines.indexOf(finish);
      setSeen(prev => prev.includes(index) ? prev : [...prev, index]);
    }
  }
  function move(label: string) {
    const result = play(state, label);
    if (!result.ok) { setNotice(explainRejection(result.error.code)); return; }
    update(result.value.nextState);
  }
  function atPoint(at: Coord) {
    if (visible.board[at.row][at.col] !== null) {
      setSelected(selected?.row === at.row && selected.col === at.col ? null : at);
      setNotice('');
    } else if (replay === null && !stopped) {
      move(displayCoord(at, visible.size));
    }
  }
  function restore() {
    update(root);
    setShowChoices(false);
    setHints(0);
    setView(v => v + 1);
  }
  function back(forward = false) {
    const result = forward ? redo(state) : undo(state);
    if (result.ok) update(result.value);
    else setNotice(explainRejection(result.error.code));
  }
  function seekReplay(index: number | null) {
    setNotice('');
    setSelected(null);
    setReplay(index);
  }
  function returnToStudy() {
    // Preserve the longest prefix that still has an annotated next move.
    let n = history.length;
    while (n && !continuations(scene, history.slice(0, n)).some(b => b.moves.length > n)) n--;
    const result = historyPrefix(state, scene.lead.length + n);
    if (result.ok) update(result.value);
  }
  function replayLine(index: number, through: number) {
    let resultState = root;
    for (const label of scene.lines[index].moves.slice(0, through)) {
      const result = play(resultState, label);
      if (!result.ok) { setNotice('这条参考变化无法继续，请换一条。'); return; }
      resultState = result.value.nextState;
    }
    update(resultState);
  }

  return <div className="ext-workshop">
    <div className="ext-question">
      <p className="ext-label">{visible.size} 路{visible.size === 5 ? '小棋盘' : ''} · {colorName(root.toPlay)}先</p>
      <h2>{scene.title}</h2>
      <p>{scene.prompt}</p>
    </div>
    <section className="ext-surface" aria-label="动手棋盘">
      <div className="ext-bar">
        <strong>{replay !== null ? '回看前谱' : stopped ? '两次停手' : '轮到' + colorName(visible.toPlay) + '棋'}</strong>
        <span aria-live="polite">{last ? <>第 {visible.moves.length} 手 · {colorName(last.color)} {last.type === 'place' ? displayCoord(last.at, visible.size) : '停手'}{captures > 0 && ' · 提 ' + captures + ' 子'}</> : '起始布局'}</span>
      </div>
      <div className="ext-board" data-fit={zoom === 0} data-zoom={zoom}>
        <Board size={visible.size} board={visible.board} mode="select" selected={selected} onSelect={atPoint}
          markers={markers} label={scene.title + (replay === null ? '，点空处落子，点棋子查气' : '，回看出题前手顺')}
          displayMode={projector ? 'projector' : 'standard'} zoom={zoom === 2 ? 1.45 : 1} resetViewKey={view}/>
      </div>
      <div className="ext-bar ext-zoom">
        <span>点棋子查气{replay === null && !stopped ? '，点空处落子' : ''}</span>
        <div className="ext-inline">
          <button type="button" onClick={() => { setZoom(0); setView(v => v + 1); }}>全盘复位</button>
          <button type="button" disabled={zoom === 2} onClick={() => setZoom(z => Math.min(z + 1, 2))}>放大 ＋</button>
        </div>
      </div>
      {inspected && selected && <div className="ext-inspect" role="status">
        <strong>{colorName(inspected.color)} {displayCoord(selected, visible.size)} 所在棋块 · {inspected.stones.length} 子 · {inspected.liberties.length} 气</strong>
        <p>{inspected.liberties.map(at => displayCoord(at, visible.size)).join('、')}</p>
        <button className="ext-text" type="button" onClick={() => setSelected(null)}>收起气点</button>
      </div>}
    </section>
    <section className="ext-response" aria-label="试下与讲解">
      {replay !== null ? <div className="ext-replay">
        <label>回看出题前的手顺 · {replay} / {scene.lead.length}
          <input type="range" min={0} max={scene.lead.length} value={replay}
            onChange={e => seekReplay(Number(e.target.value))}/>
        </label>
        <div className="ext-inline">
          <button type="button" disabled={!replay} onClick={() => seekReplay(replay - 1)}>前一手</button>
          <button type="button" disabled={replay === scene.lead.length} onClick={() => seekReplay(replay + 1)}>后一手</button>
          <button type="button" className="ext-primary" onClick={() => seekReplay(null)}>回到试下</button>
        </div>
        <p>回看时可以点棋子查气。原先的试下保留。</p>
      </div> : <>
        <div className="ext-inline ext-history">
          <button type="button" onClick={() => back()} disabled={!history.length}>退一步</button>
          <button type="button" onClick={() => back(true)} disabled={!state.redoStack.length}>重做</button>
          <button type="button" onClick={() => move('停')} disabled={stopped}>停一手</button>
          <button type="button" onClick={restore}>重摆本图</button>
          {!!scene.lead.length && <button type="button" onClick={() => seekReplay(0)}>回看前 {scene.lead.length} 手</button>}
        </div>
        {notice && <p className="ext-warning" role="alert">{notice}</p>}
        <div className="ext-feedback" aria-live="polite">
          {history.length > 0 && <p className="ext-path">本次试下　{history.join(' → ')}</p>}
          {!history.length ? <p>请轮流替双方落子。想先看一手时，可以用下方的示范。</p>
            : branch ? <>
              <p>{branch.notes[history.length - 1]}</p>
              {done && <div className="ext-note">
                <strong>变化{branchName(scene.lines.indexOf(branch))} · 走完这条线</strong>
                <p>{branch.outcome}</p>
                {(scene.count === true || (scene.count === 'after-passes' && stopped)) && <AreaComparison state={state}/>}
                <button type="button" className="ext-text" onClick={restore}>换条路试试</button>
              </div>}
            </> : <div className="ext-unknown">
              <strong>合法试下 · 这条线还没有讲解</strong>
              <p>{stopped ? '双方已停手。这里不自动判死活，可退回一步继续。' : '可以继续推演，也可以回到有讲解的分岔。这一手不判错。'}</p>
              <button type="button" className="ext-text" onClick={returnToStudy}>回到参考变化</button>
            </div>}
        </div>
        {nextMoves.length > 0 && <div className="ext-inline ext-suggest">
          {nextMoves.map((m, i) => <button key={m} type="button" className="ext-primary" onClick={() => move(m)}>
            {nextMoves.length > 1 ? '示范 ' + letter(i) : '示范下一手'}{showChoices && ' · ' + m}
          </button>)}
          <button type="button" aria-pressed={showChoices} onClick={() => { setSelected(null); setShowChoices(v => !v); }}>
            {showChoices ? '隐藏候选' : '标出候选'}
          </button>
        </div>}
        <div className="ext-hints">
          <div className="ext-inline">
            <button type="button" disabled={hints === 3} onClick={() => setHints(h => Math.min(h + 1, 3))}>
              {['提示 1 · 看哪里', '提示 2 · 找关系', '提示 3 · 试手顺', '三条提示已展开'][hints]}
            </button>
            {hints > 0 && <button type="button" className="ext-text" onClick={() => setHints(0)}>隐藏提示</button>}
          </div>
          {hints > 0 && <ol>{scene.hints.slice(0, hints).map(h => <li key={h}>{h}</li>)}</ol>}
        </div>
        <details className="ext-lines">
          <summary>对照 {scene.lines.length} 条参考变化{seen.length > 0 && ' · 已看 ' + seen.length + ' 条'}</summary>
          <p>点任一手，从本图起点重放到那里。可以接着自己走。</p>
          {scene.lines.map((line, index) => <div key={index} className="ext-branch">
            <strong>变化{branchName(index)}{seen.includes(index) && ' · 已看'}</strong>
            <div className="ext-inline">
              {line.moves.map((m, i) => <button key={i} type="button"
                aria-label={'变化' + branchName(index) + '第' + (i + 1) + '手 ' + m}
                aria-pressed={history.length === i + 1 && matching.includes(line)}
                onClick={() => replayLine(index, i + 1)}>
                {i + 1} {i % 2 ? (root.toPlay === 'B' ? '白' : '黑') : colorName(root.toPlay)} {m}
              </button>)}
            </div>
            <p>{line.outcome}</p>
          </div>)}
        </details>
      </>}
      <p className="ext-small">从本图起点建立新历史，保留已演示的前谱。这里只比较列出的应对。切换棋图会重置试下。</p>
    </section>
  </div>;
}

function Practice({ scene, projector }: { scene: Example; projector: boolean }) {
  const initial = useMemo(() => startExample(scene), [scene]);
  if (!initial.ok) return <p role="alert">这张棋图暂时无法使用，请换一张图或<a href="#/route">返回学习路线</a>。</p>;
  return <Workshop scene={scene} root={initial.value} projector={projector}/>;
}

function ChapterPage({ lesson, mark, onMark, projector = false }: Props & { lesson: Lesson }) {
  const [index, setIndex] = useState(0);
  const n = lesson.number;
  return <article className="ext-lesson" data-lesson-number={n}>
    <header className="ext-heading">
      <div className="ext-inline"><a href="#/route">← 学习路线</a><span>第 {n} 课 · {lesson.english}</span></div>
      <h1>{lesson.title}</h1>
      <p>{lesson.goal}</p>
    </header>
    <div className="ext-reading">
      <p>{lesson.explanation}</p>
      <aside><strong>再想一步</strong><p>{lesson.exception}</p></aside>
    </div>
    <nav className="ext-pick" aria-label="本课棋图">
      {lesson.examples.map((s, i) => <button type="button" key={s.position.id} aria-pressed={index === i} onClick={() => setIndex(i)}>
        <span>{i === 0 ? '例题' : '练习 ' + i}</span>{s.title}
      </button>)}
    </nav>
    <Practice key={index} scene={lesson.examples[index]} projector={projector}/>
    {n === 24 && <p className="ext-small">星位基本型参考
      <a href="https://www.nihonkiin.or.jp/member/pdf/5-4_igoshoshin_1_19ro.pdf#page=5" target="_blank" rel="noopener noreferrer">日本棋院《定石与手筋》第 1、2 图</a>
      。中文讲解、对照问题和远处配子为本课另编。</p>}
    <div className="ext-finish">
      <LessonCheck lesson={lesson}/>
      <section className="ext-transfer">
        <p className="ext-label">带到棋局里</p>
        <h2>和同伴试一次</h2>
        <p>{lesson.application}</p>
        <p><strong>复盘时尝试做到</strong>　{lesson.review}</p>
        <div className="ext-inline">
          <a href="#/play/free">开始双人对弈 →</a>
          {n >= 22 && n <= 23 && <a href="#/learn/endgame">官子专项 →</a>}
          {n === 29 && <a href="#/play/review">本机棋谱库 →</a>}
          {n >= 29 && <a href="#/learn/notebook">复盘训练本 →</a>}
          {n === 30 && <a href="#/learn/games/13">耳赤之局 · 局面判断 →</a>}
          {n !== 30 && <a href="#/learn/games">棋谱精讲 →</a>}
        </div>
      </section>
    </div>
    <nav className="ext-bottom" aria-label="学习标记和相邻课程">
      <a href={'#/route/STAGE-' + (n - 1)}>← 第 {n - 1} 课</a>
      {onMark && <div className="ext-inline" role="group" aria-label="本机自选标记">
        <button type="button" aria-pressed={mark === 'learned'} onClick={() => onMark(mark === 'learned' ? null : 'learned')}>我会了</button>
        <button type="button" aria-pressed={mark === 'practice'} onClick={() => onMark(mark === 'practice' ? null : 'practice')}>还想练习</button>
      </div>}
      {n < 30 ? <a href={'#/route/STAGE-' + (n + 1)}>第 {n + 1} 课 →</a> : <a href="#/route">回到学习路线 →</a>}
    </nav>
  </article>;
}

export function ExtendedLesson(props: Props) {
  const lesson = extendedLessons.find(item => item.number === props.number);
  return lesson
    ? <ChapterPage key={lesson.id} {...props} lesson={lesson}/>
    : <p>暂时找不到这节课。<a href="#/route">返回学习路线</a></p>;
}
