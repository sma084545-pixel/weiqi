import { useMemo, useState } from 'react';
import { chapterIntro, chapters, endingIds, makeEnding, notation, explainEnding } from './endings';
import { StudyBoard, StudioHead, Timeline, useEntry, neatList } from './shared';
import { nameOf, scoreText, point } from './rules';
import type { BoardMarker } from '../../core/rules';
const letter = (i: number) => 'ABCD'[i];
type Ending = ReturnType<typeof makeEnding>;
function Exercise({ q, mark, next }: { q: Ending; mark: (right: boolean) => void; next: () => void }) {
  const { lines, g, part, solved } = q;
  const [input, setInput] = useState(''),
    [hint, setHint] = useState(false),
    [given, setGiven] = useState<string | null>(null);
  const [branch, select] = useState(0),
    [n, move] = useState(0);
  const answer =
    part === 5
      ? String(lines[0].score.difference)
      : solved.length === lines.length
        ? 'tie'
        : solved.map(letter).join('、');
  const active = lines[branch],
    frame = active.frames[n],
    show = given !== null;
  function check(val: string) {
    setGiven(val);
    mark(val === answer);
    view(part === 5 || val === 'tie' ? 0 : 'ABCD'.indexOf(val));
  }
  function view(i: number) {
    select(i);
    move(lines[i].path.length);
  }
  const labels = lines.map((l) => l.path.map((a, i) => notation(l.frames[i], a)).join(' → '));
  const candidates = Array.from(new Set(lines.map((l) => l.path[0]).filter((p) => p !== 'pass')));
  const markers: BoardMarker[] =
    n === 0
      ? candidates.map((s) => ({ markerId: s, at: point(s, g.size), kind: 'candidate', label: '候选 ' + s }))
      : active.path[n - 1] !== 'pass'
        ? [{ markerId: 'last', kind: 'last-move', at: point(active.path[n - 1], g.size) }]
        : [];
  const why = explainEnding(q, branch);
  const spread =
    Math.max(...lines.map((x) => x.score.difference)) - Math.min(...lines.map((x) => x.score.difference));
  return (
    <div className="study-split">
      <div>
        <StudyBoard frame={frame} label={q.id + ' ' + q.title} markers={markers} />
        {show && (
          <>
            <Timeline n={n} max={active.path.length} go={move} />
            <p role="status">
              {letter(branch)} 线 ·{' '}
              {n === 0
                ? '原图'
                : notation(active.frames[n - 1], active.path[n - 1]) +
                  '，本手提 ' +
                  active.taken[n - 1] +
                  ' 子'}
            </p>
          </>
        )}
      </div>
      <div className="study-body">
        <small>
          {q.id}　{nameOf(q.actor)}先 · 白贴 {g.komi} 点
        </small>
        <h2>{q.title}</h2>
        <p>{q.ask}</p>
        <p className="study-fine">
          从图中重新开始，之前的劫史未知。每条线走完即按约定试算，剩余棋子均按活子计。只比较给出的应手。
          {part !== 5 && '若各线等价，请选「所有变化的最终分差相同」。'}
        </p>
        {part !== 5 ? (
          <div className="study-choices">
            {labels.map((l, i) => (
              <button
                key={l}
                aria-pressed={show && branch === i}
                onClick={() => (show ? view(i) : check(letter(i)))}
              >
                {letter(i)}　{l}
              </button>
            ))}
            {!show && <button onClick={() => check('tie')}>所有变化的最终分差相同</button>}
          </div>
        ) : (
          <>
            <strong>{labels[0]}</strong>
            {!show && (
              <form
                className="study-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (input.trim() && Number.isFinite(+input)) check(String(+input));
                }}
              >
                <label>
                  黑减白{' '}
                  <input
                    type="number"
                    step="any"
                    required
                    value={input}
                    onChange={(e) => setInput(e.currentTarget.value)}
                  />
                </label>
                <button className="study-main">核对</button>
              </form>
            )}
          </>
        )}
        {!show && (
          <button onClick={() => setHint(!hint)} aria-expanded={hint}>
            {hint ? '收起提示' : '给一点提示'}
          </button>
        )}
        {hint && !show && <div className="study-note">{q.hint}</div>}
        {show && (
          <>
            <div role="status" className="study-note">
              <b>
                {given === answer ? '判断正确' : '再比较一次'} ·{' '}
                {part === 5 ? '黑减白为 ' + answer : answer === 'tie' ? '各线相同' : answer + ' 线更有利'}
              </b>
              <p>
                你的选择为 {given === 'tie' ? '分差相同' : given}。
                {part !== 5 && '各线最大出入为 ' + spread + ' 点。点上方不同变化可切换棋图。'}
              </p>
            </div>
            <div className="study-note">
              <strong>逐点核账</strong>
              <p>{why.account}</p>
            </div>
            <div className="study-scores">
              {lines.map(({ score: s, taken }, i) => (
                <div key={i} className={i === branch ? 'is-active' : ''}>
                  <b>
                    {letter(i)} 线终点 · {scoreText(s.difference)}
                  </b>
                  <br />黑 {s.blackStones} 子 + {s.blackTerritory.length} 空 = {s.blackTotal}　白{' '}
                  {s.whiteStones} 子 + {s.whiteTerritory.length} 空 + {s.komi} 贴目 = {s.whiteTotal}
                  <br />
                  <small>
                    中立 {s.neutralPoints.length} 点 · {nameOf(q.actor)}提{' '}
                    {taken.reduce((a, b, i) => (i % 2 ? a : a + b), 0)} 子，对方提{' '}
                    {taken.reduce((a, b, i) => (i % 2 ? a + b : a), 0)} 子。提子不另计分。
                  </small>
                </div>
              ))}
            </div>
            <p>
              <b>{q.follow[0]}</b>　{q.follow[1]}
            </p>
            <details key={branch}>
              <summary>换个条件 · {why.transfer}</summary>
              <p>{why.answer}</p>
            </details>
            <div className="study-row">
              <button
                onClick={() => {
                  setGiven(null);
                  setHint(false);
                  move(0);
                  setInput('');
                  select(0);
                }}
              >
                重新预测
              </button>
              <button className="study-main" onClick={next}>
                {q.index === 59 ? '回到第一题' : '下一题 →'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
export function Endgame() {
  const [record, save, issue] = useEntry(
    'ENDINGS-SET',
    { index: 0, done: [] as string[], review: [] as string[] },
    (v) =>
      v &&
      Number.isInteger(v.index) &&
      v.index >= 0 &&
      v.index < 60 &&
      neatList(v.done) &&
      neatList(v.review) &&
      [...v.done, ...v.review].every((s) => endingIds.includes(s)) &&
      new Set(v.done).size === v.done.length &&
      v.review.every((s: string) => v.done.includes(s)),
  );
  const q = useMemo(() => makeEnding(record.index), [record.index]);
  const go = (index: number) => save({ ...record, index });
  function grade(ok: boolean) {
    save({
      ...record,
      done: [...new Set([...record.done, q.id])],
      review: ok ? record.review.filter((id) => id !== q.id) : [...new Set([...record.review, q.id])],
    });
  }
  return (
    <section className="studio">
      <StudioHead section="专项训练　/　60 题" title="官子与形势判断">
        <p>{chapterIntro[q.part]}</p>
      </StudioHead>
      <div className="study-tools">
        <label>
          专题{' '}
          <select value={q.part} onChange={(e) => go(+e.target.value * 10)}>
            {chapters.map((name, i) => (
              <option value={i} key={name}>
                {i + 1} · {name}
              </option>
            ))}
          </select>
        </label>
        <div className="study-row">
          {endingIds.slice(q.part * 10, q.part * 10 + 10).map((id, i) => (
            <button key={id} onClick={() => go(q.part * 10 + i)} aria-pressed={id === q.id}>
              {i + 1}
              {record.review.includes(id) ? ' ↺' : record.done.includes(id) ? ' ✓' : ''}
            </button>
          ))}
        </div>
        <small>已练 {record.done.length} / 60</small>
        {record.review.length > 0 && (
          <button
            onClick={() =>
              go(
                endingIds.findIndex((k) => record.review.includes(k)) < 0
                  ? 0
                  : endingIds.findIndex((k) => record.review.includes(k)),
              )
            }
          >
            回练 {record.review.length} 题 ↺
          </button>
        )}
      </div>
      {issue && <p role="alert">{issue}</p>}
      <Exercise key={q.id} q={q} mark={grade} next={() => go((q.index + 1) % 60)} />
      <p className="study-links">
        <a href="#/route/STAGE-23">第 23 课 · 官子价值</a>
        <a href="#/learn/territory">回到面积数子</a>
      </p>
    </section>
  );
}
