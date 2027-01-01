import { useMemo } from 'react';
import { boardStarPoints } from '../../core/board-star-points';
import type { Puzzle } from '../../core/content.generated';
import { NotebookEntry, reviewLabel, type Edit } from './Notebook';
import { currentAttempt, mistakeFor, isDue, type PuzzleProgress } from './progress';
import { credits } from './practice';
import { defaults, levels, levelTips, type Entry, type Filters } from './search';
import './library.css';

export const pageSize = 18;
function Diagram({ puzzle: p }: { puzzle: Puzzle }) {
  const { size, stones } = p.initialPosition,
    v = p.conditions.viewport;
  const n = v ? v.colEnd - v.colStart + 1 : size,
    x = v?.colStart ?? 0,
    y = v?.rowStart ?? 0;
  const offset = (i: number) => i + 0.5;
  return (
    <svg className="library-diagram" aria-hidden="true" viewBox={`0 0 ${n} ${n}`}>
      <rect width={n} height={n} fill="#edc78e" />
      <g stroke="#805b30" strokeWidth=".045">
        {Array.from({ length: n }, (_, i) => (
          <path
            key={i}
            d={`M${x ? 0 : 0.5} ${offset(i)}H${x + n < size ? n : n - 0.5} M${offset(i)} ${y ? 0 : 0.5}V${y + n < size ? n : n - 0.5}`}
          />
        ))}
      </g>
      {boardStarPoints(size).map(({ row, col }) => (
        <circle key={row + '-' + col} cx={offset(col - x)} cy={offset(row - y)} r=".105" fill="#5b4022" />
      ))}
      {stones.map(({ row, col, color }) => (
        <circle
          key={row + '-' + col}
          cx={offset(col - x)}
          cy={offset(row - y)}
          r=".453"
          fill={color === 'W' ? '#fffef6' : '#202720'}
          stroke={color === 'W' ? '#8a7b65' : '#111'}
          strokeWidth=".045"
        />
      ))}
      {p.targetMarkers.flatMap((m) =>
        m.points.map(({ row, col }) => (
          <path
            key={m.markerId + row + '-' + col}
            transform={`translate(${offset(col - x)} ${offset(row - y)})`}
            d="M0 -.24 L.22 .16 H-.22 Z"
            fill="none"
            stroke={
              stones.some((s) => s.row === row && s.col === col && s.color === 'B') ? '#ffc788' : '#aa3420'
            }
            strokeWidth=".09"
          />
        )),
      )}
    </svg>
  );
}

type LibraryProps = {
  all: Entry[];
  results: Entry[];
  progress: PuzzleProgress;
  filters: Filters;
  page: number;
  change: (value: Partial<Filters>) => void;
  goto: (page: number) => void;
  open: (index: number) => void;
  edit: Edit;
  now: number;
};
export function PuzzleLibrary({ all, results, progress, filters: f, page, change, goto, open, edit, now }: LibraryProps) {
  const options = useMemo(() => {
    const list = (key: 'topic' | 'source' | 'size' | 'answer' | 'category') => [
      ...new Set(all.map((e) => e[key])),
    ];
    return {
      tags: [...new Set(all.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
      topics: list('topic'),
      sources: list('source'),
      sizes: list('size').sort((a, b) => Number(a) - Number(b)),
      answers: list('answer'),
      categories: list('category'),
    };
  }, [all]);
  const max = Math.max(1, Math.ceil(results.length / pageSize)),
    current = Math.min(max, page),
    start = (current - 1) * pageSize;
  const done = all.filter(
    ({ item: { puzzle: p } }) => currentAttempt(progress, p.id, p.revision)?.completed,
  ).length;
  const notebook = all.map(({ item: { puzzle: p } }) =>
    mistakeFor(currentAttempt(progress, p.id, p.revision))).filter(m => m !== null);
  const due = notebook.filter(m => isDue(m, now)).length;
  const reviewed = notebook.filter(m => m.due === null).length;
  const reviewFilters = [
    ['all', '全部错题', notebook.length],
    ['due', '待复习', due],
    ['later', '已安排', notebook.length - due - reviewed],
    ['done', '复习完成', reviewed],
  ] as const;
  function select(
    key: 'source' | 'size' | 'answer' | 'category' | 'progress' | 'tag',
    name: string,
    items: string[],
  ) {
    return (
      <label>
        <span>{name}</span>
        <select value={f[key]} onChange={(event) => change({ [key]: event.target.value })}>
          <option value="">全部{name}</option>
          {items.map((value) => (
            <option key={value} value={value}>
              {value}
              {key === 'size' ? ' 路' : ''}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const order = [
    '数气',
    '找气',
    '打吃',
    '提子',
    '连接',
    '切断',
    '逃子',
    '吃子',
    '眼形',
    '做活',
    '杀棋',
    '对杀',
    '手筋',
    '劫争',
    '终局',
    '讨论',
  ];
  const canClear = Object.keys(defaults).some((k) => k !== 'review' && f[k as keyof Filters] !== defaults[k as keyof Filters]);
  const active = !!f.review || canClear;
  const pager = (
    <div className="library-pager">
      <button type="button" disabled={current === 1} onClick={() => goto(current - 1)}>
        上一页
      </button>
      <select aria-label="跳至页码" value={current} onChange={(e) => goto(+e.target.value)}>
        {Array.from({ length: max }, (_, i) => (
          <option key={i} value={i + 1}>
            {i + 1} / {max}
          </option>
        ))}
      </select>
      <button type="button" disabled={current === max} onClick={() => goto(current + 1)}>
        下一页
      </button>
    </div>
  );
  return (
    <div className="library">
      <header className="library-heading">
        <h1>互动挑战题</h1>
        <div>
          <span>
            本机已完成 <b>{done}</b> / {all.length}
          </span>
          <progress value={done} max={all.length || 1} aria-label="题库完成进度" />
        </div>
      </header>
      <div className="study-modes" role="group" aria-label="练习范围">
        <button type="button" aria-pressed={!f.review && !f.focus}
          onClick={() => change(defaults)}>全部题目</button>
        <button type="button" aria-pressed={f.focus}
          onClick={() => change({ focus: !f.focus })}>精讲题 · {all.filter(e => e.focus).length}</button>
        <button type="button" aria-pressed={!!f.review} data-testid="show-notebook"
          onClick={() => change({ ...defaults, review: f.review ? '' : 'all' })}>
          错题本 · {notebook.length}{due > 0 && <small>{due} 待复习</small>}
        </button>
      </div>
      {f.focus && <p className="library-scope-note">答题后可看观察、思路、计算、反驳和迁移。点“精讲题”可取消此项筛选。</p>}
      {f.review && <section className="notebook-panel" aria-label="本机错题本">
        <div className="review-controls">
          {reviewFilters.map(([filter, label, count]) =>
            <button type="button" key={filter} aria-pressed={filter === f.review}
              onClick={() => change({ ...defaults, review: filter })}>{label} · {count}</button>)}
          {!!results.length && <button type="button" className="start-review"
            onClick={() => open(0)}>重练当前结果 →</button>}
        </div>
        <a className="record-link" href="#/learn/notebook">从自己的棋谱出题，去复盘训练本 →</a>
        <details><summary>哪些题会收录？什么时候复习？</summary>
          <p>只收录本机明确判错的题。未收录的变化、非法着法和开放讨论都不计错。旧版仅能恢复最后一次作答判错的题。</p>
          <p>先不看提示重做。到期后独立答对，将依次间隔 1、3、7 天再练，最后一次答对后保留在“复习完成”。提前练习或看提示后答对不会推进安排，答错会重新开始。</p>
          <p>可以随时重练或逐题移除。记录与笔记保存在这台设备，共用设备的同伴也能看到。</p>
        </details>
      </section>}
      <div className="library-tools">
        <div className="library-search">
          <label>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="21"
              height="21"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="m15 15 6 6" />
            </svg>
            <input
              type="search"
              aria-label="搜索题目"
              value={f.text}
              placeholder="搜题号或考点，如 角部 做活"
              onChange={(e) => change({ text: e.target.value })}
            />
          </label>
          <button
            type="button"
            className="primary-button"
            disabled={!results.length}
            onClick={() => open(Math.floor(Math.random() * results.length))}
          >
            随机一题
          </button>
        </div>
        <div className="library-choices" role="group" aria-label="按难度筛选">
          <strong>难度</strong>
          {levels.map((name, i) => (
            <button
              key={name}
              type="button"
              title={levelTips[i]}
              aria-pressed={i === f.level}
              onClick={() => change({ level: i })}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="library-choices" role="group" aria-label="按考点筛选">
          <strong>考点</strong>
          {['', ...options.topics.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b))].map((topic) => (
            <button
              type="button"
              key={topic}
              aria-pressed={f.topic === topic}
              onClick={() => change({ topic })}
            >
              {topic || '全部考点'}
            </button>
          ))}
        </div>
        <div className="library-selects">
          {select('progress', '进度', ['未做', '尝试中', '待复习', '已完成'])}
          {select('source', '题集', options.sources)}
          {select('tag', '标签', options.tags)}
          {select('size', '棋盘', options.sizes)}
          {select('answer', '题型', options.answers)}
          {select('category', '类别', options.categories)}
          <button className="library-clear" type="button" disabled={!canClear} onClick={() => change({ ...defaults, review: f.review })}>
            清除筛选
          </button>
        </div>
      </div>
      <div className="library-bar" id="library-results">
        <h2 aria-live="polite">
          <b>{results.length}</b> 道{active ? '匹配' : '可选'}
        </h2>
        <select aria-label="题目排序" value={f.order} onChange={(e) => change({ order: e.target.value })}>
          <option value="">推荐顺序</option>
          <option value="easy">由易到难</option>
          <option value="hard">由难到易</option>
          <option value="id">按题号</option>
        </select>
        {max > 1 && pager}
      </div>
      {results.length ? (
        <div className="library-grid">
          {results.slice(start, start + pageSize).map((e, i) => {
            const {
              item: { puzzle: p, title },
            } = e;
            const attempt = currentAttempt(progress, p.id, p.revision);
            const record = mistakeFor(attempt);
            const status = record && (f.review || isDue(record, now))
              ? reviewLabel(record, now)
              : attempt?.completed
              ? '本设备已完成'
              : attempt
                  ? '尝试中'
                  : '';
            return (
              <article className="puzzle-card" key={p.id} data-id={p.id}>
                <Diagram puzzle={p} />
                <div className="library-copy">
                  <div className="library-meta">
                    <span>{levels[e.level]}</span>
                    <span>{e.topic}</span>
                    {e.focus && <span className="focus-label">精讲</span>}
                    {status && <em>{status}</em>}
                  </div>
                  <h3>{title}</h3>
                  <p>
                    {p.firstPlayer === 'B' ? '黑先' : '白先'} · {e.size} 路 ·{' '}
                    {e.steps ? '主线 ' + e.steps + ' 手' : e.answer}
                  </p>
                  {e.source === '每周棋题' && (
                    <small className="library-tags">{e.tags.slice(0, 3).join(' · ')}</small>
                  )}
                </div>
                {record && !!f.review && <NotebookEntry record={record} id={p.id}
                  revision={p.revision} edit={edit} />}
                <div className="library-foot">
                  <span>
                    {e.source}　{p.id}
                  </span>
                  <button
                    type="button"
                    data-open={p.id}
                    onClick={() => open(start + i)}
                    aria-label={(attempt ? '再次作答' : '开始作答') + ' ' + p.id}
                  >
                    {attempt ? '再次作答' : '开始作答'} →
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-results">
          <h2>{f.review && !notebook.length ? '错题本还是空的' :
            f.review === 'due' && !due ? '目前没有到期的题目' : '没有符合筛选条件的题目'}</h2>
          <p>{f.review && !notebook.length ? '明确判错后会自动收录，未收录的合法变化不会计错。' : '试试更短的关键词，或放宽筛选条件。'}</p>
          <button type="button" className="outline-button" onClick={() => change(defaults)}>
            显示全部题目
          </button>
        </div>
      )}
      {max > 1 && <div className="library-bottom">{pager}</div>}
      <details className="library-notes">
        <summary>选题说明与题目来源</summary>
        <p>
          用空格组合关键词，支持题号、题名、题干和标签。随机一题和下一题都在本次结果里选。待复习包括本机新错题和已到复习时间的题。未收录的变化不会判错。
        </p>
        <p>
          难度仅供选题。入门练数气和一步死活，基础练单手判断和两步计算，进阶至高阶包含多手变化。主线手数含双方着手。
        </p>
        {Object.values(credits).map((c) => (
          <p key={c.title}>
            <a href={c.source} target="_blank" rel="noreferrer">
              {c.title}
            </a>{' '}
            · {c.authors}。{c.changes}，改编内容沿用{' '}
            <a href={c.href} target="_blank" rel="noreferrer">
              {c.license}
            </a>
            。
          </p>
        ))}
      </details>
    </div>
  );
}
