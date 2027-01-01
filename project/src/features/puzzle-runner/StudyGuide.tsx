import { useMemo, useState } from 'react';
import { Board } from '../../components/Board';
import type { CatalogItem } from './catalog';
import { focusReading, hasFocus } from './focusLessons';
import { replayLine } from './reading';
import { lineText } from './practice';

function LineViewer({ item }: { item: CatalogItem }) {
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState(0);
  const { puzzle, practice } = item;
  const lines = practice?.lines ?? [];
  const wrong = practice?.wrong ?? [];
  const options = [...lines, ...wrong];
  const path = options[index];
  const frames = useMemo(() => path ? replayLine(puzzle, path) : [], [puzzle, path]);
  const frame = frames[step];
  if (!frame) return null;
  const last = frame.state.lastMove;
  return (
    <section aria-label="逐手读谱" className="guided-replay">
      <div>
        <div className="replay-controls">
          <label>逐手读谱
            <select value={index} aria-label="精讲演示变化" onChange={e => {
              setStep(0); setIndex(+e.target.value);
            }}>
              {options.map((line, i) => (
                <option key={line + i} value={i}>
                  {i < lines.length ? '正解 ' + (i + 1) : '反驳 ' + (i + 1 - lines.length)} · {line.length / 2} 手
                </option>
              ))}
            </select>
          </label>
        </div>
        <Board label="解题演示棋盘" mode="readonly" selected={null} onSelect={() => {}} onPlay={() => {}}
          size={frame.state.size} board={frame.state.board} region={puzzle.conditions.viewport}
          markers={last?.type === 'place'
            ? [{ markerId: 'replay', kind: 'last-move', at: last.at, label: '本手' }]
            : []} />
        <div className="replay-controls">
          <button type="button" disabled={!step} onClick={() => setStep(step - 1)}>上一步</button>
          <span>{step} / {frames.length - 1}</span>
          <button type="button" disabled={step >= frames.length - 1} onClick={() => setStep(step + 1)}>下一步</button>
        </div>
      </div>
      <div>
        <strong>{index < lines.length ? '原谱正解' : '已核查反驳'}</strong>
        <p>{lineText(path)}</p>
        <div aria-live="polite" className="replay-observation">
          <strong>{frame.title}</strong>
          <p>{frame.detail}</p>
        </div>
        <p>本图只演示这条变化。落子后的气数和提子由规则引擎逐手核对，不判断未收录的着法。</p>
      </div>
    </section>
  );
}

function GuideContents({ item, openRelated }: { item: CatalogItem; openRelated?: (id: string) => void }) {
  const reading = useMemo(() => focusReading(item), [item]);
  const isDiscussion = item.puzzle.answer.type === 'open-text';
  return (
    <>
      {reading && <dl>
        <dt>观察</dt><dd>{reading.observe}</dd>
        <dt>思路</dt><dd>{reading.plan}</dd>
        <dt>计算</dt><dd>{reading.calculate}</dd>
        <dt>{isDiscussion ? '反方观点' : '反驳'}</dt><dd>{reading.compare}</dd>
        <dt>迁移</dt><dd>{reading.transfer}
          {reading.next && openRelated && <button type="button" className="transfer-button"
            onClick={() => openRelated(reading.next!)}>对照练习 · {reading.next} →</button>}
        </dd>
      </dl>}
      {item.practice?.lines.length ? <LineViewer item={item} /> : null}
    </>
  );
}

export function StudyGuide({ item, openRelated, onOpen }: {
  item: CatalogItem; openRelated?: (id: string) => void; onOpen: () => void;
}) {
  const [open, setOpen] = useState(false);
  const focus = hasFocus(item);
  if (!focus && !item.practice?.lines.length) return null;
  return (
    <section className="study-guide">
      <button type="button" aria-expanded={open} className="guide-toggle" onClick={() => {
        if (!open) onOpen();
        setOpen(!open);
      }}>
        {open ? '收起' : '查看'}{focus ? '本题精讲' : '逐手解析'}
        <span>{focus ? '观察 · 思路 · 计算 · 反驳 · 迁移' : '逐手核对气、提子和连接'}</span>
      </button>
      {open && <GuideContents item={item} openRelated={openRelated} />}
    </section>
  );
}
