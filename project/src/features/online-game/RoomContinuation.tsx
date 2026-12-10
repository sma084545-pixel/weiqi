import {useId,useMemo,type ReactNode} from 'react';
import {Board} from '../../components/Board';
import type {Color,GameState} from '../../core/content.generated';
import type {ConnectionState} from './client';
import {replayContinuation} from './continuation';

export interface OnlineReviewContinuation {
  canInvite: boolean;
  invite(game:GameState): boolean;
  panel: ReactNode;
}

interface Props {
  connection: ConnectionState;
  color: Color;
  panelId?: string;
  onAnswer(id:string,accept:boolean): void;
  onEnter(id:string): void;
  onReturn(): void;
}

const label=(color:Color)=>color==='B'?'黑方':'白方';

export function RoomContinuationPanel({connection,color,panelId,onAnswer,onEnter,onReturn}:Props){
  const id=useId();
  const {room,game,pending,status,continuation,continuationMessage}=connection;
  const offer=continuation?.offer;
  const ready=continuation?.ready??[];
  const source=room?.continuation;
  const disabled=status!=='ready'||pending;
  const sent=offer?.by===color;
  const preview=useMemo(()=>game&&offer&&!sent?replayContinuation(game,offer.point):null,[game,offer,sent]);

  if(!connection.continuationSupported||!(source||offer||ready.length||continuationMessage))return null;
  return <section id={panelId} tabIndex={panelId?-1:undefined} className="room-continuation" aria-labelledby={id}>
    <h3 id={id}>联机续弈邀请</h3>
    <p role="status">{continuationMessage}</p>
    {offer&&<div className="continuation-offer">
      <p>{sent?'等待原对手确认':`${label(offer.by)}邀请你继续`} · 第 {offer.hand} 手后</p>
      {!sent&&preview&&<>
        <p>保留原执色，轮到{label(preview.toPlay)}。请先核对起点。</p>
        <Board board={preview.board} size={preview.size} mode="readonly" selected={null} onSelect={()=>{}}
          showCoordinates zoom={.75} label="续弈邀请盘面预览"/>
      </>}
      <div className="online-actions">
        {!sent&&<button type="button" className="online-primary" disabled={disabled||!preview}
          onClick={()=>onAnswer(offer.id,true)}>确认续弈邀请</button>}
        <button type="button" disabled={disabled} onClick={()=>onAnswer(offer.id,false)}>{sent?'取消续弈邀请':'拒绝续弈邀请'}</button>
      </div>
    </div>}
    {ready.length>0&&<ul className="continuation-rooms">
      {ready.map(target=><li key={target.id}>
        <span>第 {target.hand} 手后 · {label(target.toPlay)}先行 · 房间 {target.code}</span>
        <button type="button" className="online-primary" disabled={disabled}
          onClick={()=>onEnter(target.id)}>加入新续弈房间</button>
      </li>)}
    </ul>}
    {source&&<div>
      <p>从原房间 {source.sourceCode} 的第 {source.hand} 手后续弈 · {label(source.toPlay)}先行。</p>
      <button type="button" disabled={disabled} onClick={onReturn}>返回原房间</button>
    </div>}
  </section>;
}
