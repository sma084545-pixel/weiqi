import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {Color,GameState} from '../../core/content.generated';
import type {AiDifficulty} from '../../core/analysis/ai-contract';
import {browserStoragePort} from '../../core/unified-persistence';
import {openReviewRecord} from './storage';
import type {ReviewRecord} from './model';
import {ReviewWorkspace} from './ReviewWorkspace';
import type {OnlineReviewContinuation} from '../online-game/RoomContinuation';
import {REVIEW_LIBRARY_ROUTE} from '../learning-hub/registry';
import './ReviewWorkspace.css';

export function ReviewActions({game,index,humanColor,title,onOpen,finishedOnly=false,difficulty='standard',online}:{game:GameState;index:number;humanColor:Color;title:string;onOpen?:()=>void;finishedOnly?:boolean;difficulty?:AiDifficulty;online?:OnlineReviewContinuation}){
  const port=useMemo(()=>browserStoragePort(),[]),dialog=useRef<HTMLDialogElement>(null),label=useId();
  const [record,setRecord]=useState<ReviewRecord|null>(null),[tab,setTab]=useState<'overview'|'continue'>('continue'),[issue,setIssue]=useState('');
  const [openChoice,setOpenChoice]=useState(false);
  const gate=useRef(false);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const close=()=>{dialog.current?.close();setRecord(null);gate.current=false;};
  const open=async(next:'overview'|'continue',choose=false)=>{
    if(gate.current)return;gate.current=true;onOpen?.();
    try {
      const saved=await openReviewRecord(port,game,humanColor,title,index);
      if(!alive.current)return;
      setTab(next);setOpenChoice(choose);setRecord(saved);setIssue('');
    }catch(e){gate.current=false;if(alive.current)setIssue(e instanceof Error?e.message:'无法保存独立复盘。');}
  };
  useLayoutEffect(()=>{
    const node=dialog.current;if(!record||!node)return;
    if(!node.open)node.showModal();return()=>{if(node.open)node.close();};
  },[!!record]);
  if(game.mode!=='full-game'||(finishedOnly&&game.phase!=='finished'))return null;
  return <section className="review-launcher" aria-label="复盘与续下">
    <button type="button" className="primary-action" onClick={()=>void open('continue')}>打开交互复盘</button>
    <button type="button" onClick={()=>void open('continue',true)}>从当前盘面继续</button>
    {game.phase==='finished'&&<button type="button" onClick={()=>void open('overview')}>AI 复盘</button>}
    <a className="outline-link" href={REVIEW_LIBRARY_ROUTE}>查看已保存棋谱</a>
    <p>当前第 {index} 步 · 变化保存在本机棋谱库</p>
    {issue&&<p role="alert">{issue}</p>}
    <dialog ref={dialog} className="review-workspace" aria-labelledby={label} onCancel={event=>{
      if(event.target===event.currentTarget){setRecord(null);gate.current=false;}
    }}>
      {record&&<><header className="review-topbar"><div><span>{record.title}</span><h1 id={label}>交互式复盘</h1></div><button type="button" onClick={close}>返回原对局（第 {index} 步）</button></header><ReviewWorkspace initialRecord={record} initialTab={tab} initialDifficulty={difficulty} port={port} openChoice={openChoice} online={online}/></>}
    </dialog>
  </section>;
}
