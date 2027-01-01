import { useState, type ReactNode } from 'react';
import { Board } from '../../components/Board';
import { browserStoragePort } from '../../core/unified-persistence';
import type { BoardMarker, Coord, GameState, GameSnapshot } from '../../core/rules';
import './studio.css';
export function StudioHead({
  title,
  section,
  children,
}: {
  title: string;
  section: string;
  children?: ReactNode;
}) {
  return (
    <header className="studio-heading">
      <a href="#/route">← 学习路线</a>
      <span>{section}</span>
      <h1>{title}</h1>
      {children}
    </header>
  );
}
export function StudyBoard({
  frame,
  label,
  markers = [],
  choose,
  selection = null,
}: {
  frame: GameState | GameSnapshot;
  label: string;
  markers?: BoardMarker[];
  choose?: (p: Coord) => void;
  selection?: Coord | null;
}) {
  const [zoom, setZoom] = useState(0.82);
  return (
    <div className="study-board" data-fit={zoom === 0.82} data-lines={frame.size}>
      <Board
        size={frame.size}
        board={frame.board}
        mode={choose ? 'select' : 'readonly'}
        label={label}
        selected={selection}
        onSelect={choose ?? (() => {})}
        showCoordinates
        markers={markers}
        zoom={zoom}
      />
      <div className="study-row">
        <small>{frame.size} 路全盘</small>
        <button onClick={() => setZoom(zoom === 0.82 ? 1.25 : 0.82)}>
          {zoom === 0.82 ? '放大棋盘' : '恢复大小'}
        </button>
      </div>
    </div>
  );
}
export function Timeline({
  n,
  max,
  go,
  label = '手数',
}: {
  n: number;
  max: number;
  go: (v: number) => void;
  label?: string;
}) {
  return (
    <div className="study-timeline">
      <input
        type="range"
        aria-label={label}
        min={0}
        max={max}
        value={n}
        onChange={(e) => go(+e.currentTarget.value)}
      />
      <div className="study-row">
        <button onClick={() => go(0)} disabled={!n}>
          起点
        </button>
        <button disabled={!n} onClick={() => go(n - 1)}>
          上一步
        </button>
        <output>
          {n} / {max}
        </output>
        <button disabled={n === max} onClick={() => go(n + 1)}>
          下一步
        </button>
        <button disabled={n === max} onClick={() => go(max)}>
          末尾
        </button>
      </div>
    </div>
  );
}
// Per-item keys isolate classroom notes, replay progress and the original learning record.
export function useEntry<T>(id: string, initial: T, valid: (v: any) => boolean, group = 'learning-progress') {
  const key = 'go-club:' + group + ':studio:' + id + ':v1';
  const read = () => {
    try {
      const raw = browserStoragePort().getItem(key);
      if (raw === null) return { value: initial, issue: '' };
      const obj = JSON.parse(raw);
      if (
        obj?.schemaVersion === 1 &&
        obj.revision === 1 &&
        obj.id === id &&
        obj.rulesetId === 'GO-CLUB-AREA-1' &&
        valid(obj.data)
      )
        return { value: obj.data as T, issue: '' };
      throw Error();
    } catch {
      return { value: initial, issue: '本机这条记录未能读取，原内容已保留。可先备份再重新开始。' };
    }
  };
  const [saved, set] = useState(read);
  function update(value: T, remove = false) {
    try {
      if (saved.issue.includes('未能读取') && !remove) {
        set({ ...saved, value });
        return false;
      }
      const port = browserStoragePort();
      if (remove) port.removeItem(key);
      else
        port.setItem(
          key,
          JSON.stringify({ schemaVersion: 1, revision: 1, rulesetId: 'GO-CLUB-AREA-1', id, data: value }),
        );
      set({ value, issue: '' });
      return true;
    } catch {
      set({ value: remove ? saved.value : value, issue: '本次修改未写入本机，请先保留内容并检查存储空间。' });
      return false;
    }
  }
  return [saved.value, update, saved.issue] as const;
}
export const neatList = (v: any) =>
  Array.isArray(v) && v.every((i) => typeof i === 'string' && i.length < 90);
