import {notebookLink} from '../studio/Notebook';
import {displayCoord} from '../../core/coordinates';
import type {ReviewRecord} from './model';
import {sampleComment} from './analysis';
import type {useWholeGameReview} from './useWholeGameReview';

export function OriginalReviewReport({record, review, onJump, onRetry}: {
  record: ReviewRecord;
  review: ReturnType<typeof useWholeGameReview>;
  onJump: (step: number) => void;
  onRetry: (step: number) => void;
}) {
  const {game} = record;
  const {report, samples, phase} = review;
  const exportReport = () => {
    const text = `# ${record.title} · 原局复盘\n\n原棋谱编号：${game.id}；总操作 ${game.moves.length} 步。\n\n${report?.summary ?? '基础巡检待完成。'}\n\n${report?.moments.map(moment => `- 第 ${moment.index} 步：${moment.text} ${sampleComment(moment, samples) ?? ''}`).join('\n') ?? ''}\n\n抽样局面：${samples.length}。\n`;
    const url = URL.createObjectURL(new Blob([text], {type: 'text/markdown;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${record.id}-复盘.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return <section className="review-report">
    <h2>原局 AI 复盘与总结</h2>
    <p role="status" data-testid="whole-review-status" data-state={phase}>{review.message || '准备复盘…'}</p>
    <p>自动核查全盘基础战术，选取最多四个局面请求标准 KataGo 分析。</p>
    <div className="review-buttons">
      {(phase === 'engine' || phase === 'local') && <button type="button" onClick={review.cancel}>取消自动分析</button>}
      {(phase === 'error' || phase === 'cancelled') && <button type="button" onClick={review.retry}>重试未完成的分析</button>}
      <button type="button" onClick={exportReport}>导出复盘报告</button>
    </div>
    {report && <>
      <p>{report.summary}</p>
      <h3>下一盘练习</h3><p>{report.next}</p>
      <div className="review-moments">{report.moments.map(moment => {
        const comment = sampleComment(moment, samples);
        return <article key={moment.index} data-moment-index={moment.index}>
          <span>第 {moment.index} 步 · {moment.kind === 'positive' ? '局部变化' : '值得检查'}</span>
          <h3>{moment.title}</h3><p>{moment.text}</p>
          {moment.refutation && <p>已验证的下一手：对手可在 {displayCoord(moment.refutation.at, game.size)} 提走 {moment.refutation.captured} 颗棋。</p>}
          {comment && <p className="review-engine-note">{comment}</p>}
          <div className="review-buttons">
            <a className="study-direct" href={notebookLink(record.id,moment.beforeIndex)}>做成复盘练习</a><button type="button" onClick={() => onJump(moment.index)}>查看这一手</button>
            <button type="button" onClick={() => onRetry(moment.beforeIndex)}>重新尝试（回到落子前）</button>
          </div>
        </article>;
      })}</div>
      {report.moments.length === 0 && <p>本次没有找到可核实的基础战术关键手。</p>}
      <p>学习入口 <a href="#/learn/liberties">气实验室</a> · <a href="#/route/STAGE-04">连接与切断</a> · <a href="#/play/guided">辅助下棋</a></p>
    </>}
  </section>;
}
