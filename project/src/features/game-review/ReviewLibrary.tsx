import {useMemo, useRef, useState} from 'react';
import {rulesEngine, MAX_GAME_BYTES} from '../../core/rules';
import {browserStoragePort} from '../../core/unified-persistence';
import type {ReviewRecord} from './model';
import {loadReviewRecord, openReviewRecord, reviewLibrary} from './storage';
import {ReviewWorkspace} from './ReviewWorkspace';
import {REVIEW_LIBRARY_ROUTE} from '../learning-hub/registry';

export function ReviewLibrary({recordId}: {recordId?: string}) {
  const port = useMemo(() => browserStoragePort(), []);
  const input = useRef<HTMLInputElement>(null);
  const [issue, setIssue] = useState('');
  const [opening, setOpening] = useState(false);
  const entries = useMemo(() => recordId ? [] : reviewLibrary(port), [port, recordId]);
  const opened = useMemo((): {record?: ReviewRecord; error?: string} => {
    if (!recordId) return {};
    try { return {record: loadReviewRecord(port, recordId)}; }
    catch (error) {return {error: error instanceof Error ? error.message : '本机棋谱暂时无法读取。'};}
  }, [port, recordId]);

  const importGame = async (file: File) => {
    setOpening(true);
    try {
      if (file.size > MAX_GAME_BYTES) throw Error('棋局文件超过可重放大小。');
      const result = rulesEngine.restoreGame(await file.text());
      if (!result.ok || result.value.mode !== 'full-game') throw Error('请选择由本网站导出的完整棋局 JSON。');
      const {value: game} = result;
      const record = await openReviewRecord(port, game, 'B', file.name.slice(0, 120), game.moves.length);
      window.location.hash = `${REVIEW_LIBRARY_ROUTE}/${record.id}`;
    } catch (error) {
      setIssue(error instanceof Error ? error.message : '棋谱读取失败。');
    } finally {setOpening(false);}
  };

  if (opened.record) return <div className="review-page">
    <header className="review-topbar"><div><span>{opened.record.title}</span><h1>交互式复盘</h1></div>
      <a className="outline-link" href={REVIEW_LIBRARY_ROUTE}>返回棋谱库</a></header>
    <ReviewWorkspace key={opened.record.id} port={port} initialRecord={opened.record} initialTab="continue"/>
  </div>;
  return <section className="review-library">
    <h1>本机棋谱库</h1><p><a className="study-direct" href="#/learn/notebook">复盘训练本</a>　<a className="study-direct" href="#/learn/games">15 盘精讲棋谱</a></p>
    {opened.error && <p role="alert">{opened.error}</p>}
    {recordId ? <a href={REVIEW_LIBRARY_ROUTE}>查看本机全部棋谱</a> : <>
      <p>打开保存的原局和变化，或读取已导出的完整棋局 JSON。</p>
      <button type="button" disabled={opening} onClick={() => input.current?.click()}>打开棋局 JSON</button>
      <input ref={input} hidden type="file" accept=".json,application/json" aria-label="选择完整棋局 JSON"
        onChange={event => {const file = event.currentTarget.files?.[0]; if (file) void importGame(file);event.currentTarget.value = '';}}/>
      {issue && <p role="alert">{issue}</p>}
      {entries.length === 0 ? <p>本设备还没有保存的复盘棋谱。</p> : <ul>{entries.map(entry => <li key={entry.id}>
        <a href={`${REVIEW_LIBRARY_ROUTE}/${entry.id}`}>{entry.title}</a><span>{entry.size ? `${entry.size} 路 · ` : ''}{entry.count} 条变化</span>
      </li>)}</ul>}
    </>}
  </section>;
}
