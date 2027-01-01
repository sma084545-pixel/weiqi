import { Fragment, useMemo } from 'react';
import { Board } from '../../components/Board';
import { extendedLessons } from '../extended-lessons/data';
import { startExample } from '../extended-lessons/model';
import { studyRoutes, stageRoute } from '../learning-hub/registry';
import type { StageId, LearningProgress } from '../learning-hub/types';

const captions = [
  '找断点，试应手',
  '60 道收束练习',
  '15 盘逐手推演',
  '12 个社团专题',
  '重下自己的棋',
  '回练已知错手',
];
export function StudyLinks() {
  return (
    <nav className="study-portals" aria-label="专题与个人复习">
      {studyRoutes.map(([id, title, to], i) => (
        <a key={id} href={to}>
          <strong>{title}</strong>
          <small>{captions[i]}</small>
        </a>
      ))}
    </nav>
  );
}
export function MoreStages({ progress }: { progress: LearningProgress }) {
  const previews = useMemo(() => extendedLessons.map((l) => startExample(l.examples[0])), []);
  return (
    <>
      {extendedLessons.map((l, i) => {
        const mark = progress.stageMarks[l.id as StageId],
          initial = previews[i];
        return (
          <Fragment key={l.id}>
            {i % 6 === 0 && (
              <div className="adv-route-divider">
                <h2>{['中级篇 · 全局与局部', '提高篇 · 计算与取舍', '实战篇 · 十九路与自我复盘'][i / 6]}</h2>
                <p>
                  第 {l.number} 至 {l.number + 5} 课
                </p>
              </div>
            )}
            <article className="stage-row" data-stage-id={l.id}>
              <div className="stage-number">{l.number}</div>
              <div className="stage-copy">
                <div className="stage-heading">
                  <h2>{l.title}</h2>
                  {progress.visitedModuleIds.includes('stage-' + l.number + '-guide') && (
                    <span className="visited-label">已访问</span>
                  )}
                </div>
                <p>{l.goal}</p>
                <p className="stage-status">{l.examples[0].prompt}</p>
                <a className="primary-link" href={stageRoute(l.number)}>
                  开始本课 →
                </a>
                {mark && <span>　{mark === 'learned' ? '我会了' : '还想练习'}</span>}
              </div>
              <div className="stage-board">
                {initial.ok && (
                  <Board
                    size={initial.value.size}
                    board={initial.value.board}
                    label={l.title + ' 预览'}
                    mode="readonly"
                    showCoordinates={false}
                    zoom={0.75}
                    selected={null}
                    onSelect={() => {}}
                  />
                )}
              </div>
            </article>
          </Fragment>
        );
      })}
    </>
  );
}
