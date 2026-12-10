import type {CSSProperties, ReactNode} from 'react';
import {modeLabels, type Variation} from './variations';

interface Props {
  lines: Variation[];
  active: Variation | undefined;
  busy: boolean;
  onSelect: (id: string | null) => void;
  onRename: () => void;
  onDelete: () => void;
  editor: ReactNode;
}

export function VariationList({lines, active, busy, onSelect, onRename, onDelete, editor}: Props) {
  const children = new Map<string | null, Variation[]>();
  const names = new Map(lines.map(line => [line.id, line.name]));
  for (const line of lines) {
    const siblings = children.get(line.fork.lineId) ?? [];
    siblings.push(line);
    children.set(line.fork.lineId, siblings);
  }
  const pending = [...(children.get(null) ?? [])].reverse().map(line => ({line, depth: 1}));
  const rows: typeof pending = [];
  while (pending.length) {
    const item = pending.pop()!;
    rows.push(item);
    for (const line of [...(children.get(item.line.id) ?? [])].reverse()) pending.push({line, depth: item.depth + 1});
  }

  return <aside className="review-side" aria-label="棋局变化">
    <h2>棋局变化</h2>
    <ol className="variation-list">
      <li><button type="button" disabled={busy} aria-current={!active ? 'true' : undefined} onClick={() => onSelect(null)}>原始棋谱主线</button></li>
      {rows.map(({line, depth}) => <li key={line.id} style={{'--depth': Math.min(depth, 4)} as CSSProperties}>
        <button type="button" disabled={busy} aria-current={active?.id === line.id ? 'true' : undefined} onClick={() => onSelect(line.id)}>
          <strong>{line.name}</strong>
          <small>{modeLabels[line.mode]} · {names.get(line.fork.lineId ?? '') ?? '主线'}第 {line.fork.step} 步起</small>
        </button>
      </li>)}
    </ol>
    {lines.length === 0 && <p>选好局面后，可落子或创建变化。</p>}
    {active && <div className="review-buttons">
      <button type="button" disabled={busy} onClick={onRename}>重命名</button>
      <button type="button" disabled={busy} onClick={onDelete}>删除变化</button>
    </div>}
    {editor}
  </aside>;
}
