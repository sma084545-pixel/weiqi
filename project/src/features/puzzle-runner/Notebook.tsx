import { useState } from 'react';
import { isDue, type Mistake } from './progress';

export type Edit = (id: string, revision: number, note: string | null) => void;
const when = (value: number) => new Date(value).toLocaleString('zh-CN', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});

export function reviewLabel(m: Mistake, now: number) {
  return m.due === null ? '复习完成' : isDue(m, now) ? '待复习' : when(m.due) + ' 再练';
}

export function NotebookEntry({ record, id, revision, edit }: {
  record: Mistake; id: string; revision: number; edit: Edit;
}) {
  const [note, setNote] = useState(record.note);
  const [confirm, setConfirm] = useState(false);
  return (
    <details className="notebook-entry">
      <summary>查看错因与笔记{record.note ? ' · 有笔记' : ''}</summary>
      <div>
        <p>{record.failedAt === null ? '旧版仅保留了上次判错结果。' :
          '最近答错于 ' + when(record.failedAt) + '，已记录 ' + record.count + ' 次。'}</p>
        {record.answer && <p>{record.answer}</p>}
        <label>
          我的复盘
          <textarea value={note} maxLength={240} rows={2}
            placeholder="下次遇到这种棋形，我要先看……"
            onChange={e => setNote(e.target.value)} />
        </label>
        <div className="entry-actions">
          <button type="button" disabled={note === record.note}
            onClick={() => edit(id, revision, note)}>保存笔记</button>
          <button type="button" onClick={() => setConfirm(!confirm)}>
            {confirm ? '取消移除' : '移出错题本'}
          </button>
        </div>
        {confirm && <div role="group" aria-label="确认移出错题本">
          <p>移除本题的错题记录和笔记，保留作答次数与完成进度。</p>
          <button type="button" onClick={() => edit(id, revision, null)}>确认移除</button>
        </div>}
      </div>
    </details>
  );
}
