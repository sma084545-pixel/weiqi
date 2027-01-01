import {useMemo,useState} from 'react';
import {Board} from '../../components/Board';
import {displayCoord} from '../../core/coordinates';
import {RULE_ERROR_ZH,type BoardMarker,type Coord,type GameState,type Trial} from '../../core/rules';
import {chapters,connectionScenes,type BridgeScene} from './scenes';
import {evaluateBridge,inspect,playAt,replayBridge,sideName,startBridge} from './model';
import './connection.css';

const hintNames=['看哪里','比较两条路','看关键一步'];
const maxSteps=16;

export function ConnectionLesson({projector=false}:{projector?:boolean}={}){
  const [index,setIndex]=useState(0);
  const scene=connectionScenes[index];
  return <article className="bridge">
    <header className="page-intro">
      <p><a href="#/route/STAGE-04">← 返回第四课</a></p>
      <h1>连接与切断</h1>
      <p>想接时，顺着同色棋找路。想断时，先替对方找路。最后，数一遍新棋块的气。</p>
    </header>

    <nav className="bridge-menu" aria-label="专题选图">
      <label>选择棋图
        <select value={index} onChange={e=>setIndex(Number(e.currentTarget.value))}>
          {chapters.map(chapter=><optgroup key={chapter} label={chapter}>
            {connectionScenes.map((s,i)=>s.chapter===chapter&&
              <option key={s.id} value={i}>{i+1}. {s.title} · {sideName(s.position.toPlay)}先</option>)}
          </optgroup>)}
        </select>
      </label>
      <div className="bridge-row">
        <button type="button" disabled={!index} onClick={()=>setIndex(index-1)}>← 上一图</button>
        <span>{index+1} / {connectionScenes.length}</span>
        <button type="button" disabled={index===connectionScenes.length-1} onClick={()=>setIndex(index+1)}>下一图 →</button>
      </div>
    </nav>

    <BridgeBoard key={scene.id} scene={scene} projector={projector}/>
    <footer className="entry-pair">
      <p>两人一盘，先让同伴预测应手，再用棋盘核实。全部练习只检查指定的局部目标，不判全盘胜负。</p>
      <a href="#/route/STAGE-07">继续比较好形与坏形 →</a>
    </footer>
  </article>;
}

type Example={index:number;step:number};
function BridgeBoard({scene,projector}:{scene:BridgeScene;projector:boolean}){
  const [history,setHistory]=useState<Trial[]>([]);
  const [example,setExample]=useState<Example|null>(null);
  const [selection,select]=useState<Coord|null>(null);
  const [hintCount,hints]=useState(0);
  const [error,report]=useState('');
  const defaultZoom=scene.size===9?.85:1;
  const [zoom,setZoom]=useState(defaultZoom);
  const [viewKey,setViewKey]=useState(0);

  const initial=useMemo(()=>startBridge(scene),[scene]);
  const line=example?scene.examples[example.index]:null;
  const path=useMemo(()=>example?replayBridge(scene,example.index,example.step):history,[example,scene,history]);
  if(!initial.ok||!path)return <div role="alert">本图无法核对。请切换到另一图，或<a href="#/route/STAGE-04">返回第四课</a>。</div>;
  const last=path.at(-1);
  const state=last?.nextState??initial.value;
  const label=(at:Coord)=>displayCoord(at,scene.size);
  const markerList=(points:Coord[],kind:'target'|'group',color:'B'|'W')=>points.flatMap((at,i)=>
    state.board[at.row][at.col]===color ? [{markerId:kind+'-'+i,at,kind,label:sideName(color)+'棋目标 '+(i+1)}] : []);
  const markers:BoardMarker[]=[
    ...markerList(scene.targets,'target','B'),
    ...markerList(scene.support,'group','W'),
    ...(state.lastMove?.type==='place'?[{markerId:'last',kind:'last-move' as const,at:state.lastMove.at,label:'最后一手'}]:[]),
  ];
  const result=!example&&path.length===1?evaluateBridge(scene,path[0]):null;
  const advice=result&&result.reply;
  const setPoint=(at:Coord)=>{report('');select(at);};
  const submit=()=>{
    if(!selection||example||history.length>=maxSteps)return;
    const trial=playAt(state,selection);
    if(!trial.ok){report(RULE_ERROR_ZH[trial.error.code]);return;}
    setHistory([...history,trial.value]); select(null);report('');
  };
  const changeExample=(next:Example|null)=>{select(null);report('');setExample(next);};
  const reset=()=>{changeExample(null);setHistory([]);hints(0);};
  const resetView=()=>{setZoom(defaultZoom);setViewKey(k=>k+1);};
  const moveName=(g:GameState)=>g.lastMove?.type==='place'?sideName(g.lastMove.color)+' '+label(g.lastMove.at):'';
  const limit=history.length>=maxSteps;
  return <section className="bridge-panel" data-bridge={scene.id}>
    <div className="bridge-intro">
      <p className="entry-eyebrow">{scene.chapter} · 完整{scene.size}路{scene.size===5?'小棋盘':''}</p>
      <h2>{scene.title}</h2>
      <p>{scene.question}</p>
    </div>
    <div className="bridge-columns">
      <div className="bridge-visual">
        <div className="bridge-key">
          <span>△ 黑 {scene.targets.map(label).join('、')}</span>
          {scene.support.length>0&&<span>□ 白 {scene.support.map(label).join('、')}</span>}
        </div>
        <Board size={scene.size} board={state.board} label={scene.title+'，'+(example?'变化示范':sideName(state.toPlay)+'方选点')}
          selected={selection} onSelect={setPoint} markers={markers} mode={example||limit?'readonly':'select'}
          zoom={zoom} resetViewKey={viewKey} displayMode={projector?'projector':'standard'}/>
        <div className="bridge-row bridge-zoom">
          <button type="button" onClick={()=>setZoom(Math.max(.75,zoom-.25))} disabled={zoom<=.75}>缩小</button>
          <button type="button" onClick={resetView}>复位视图</button>
          <button type="button" onClick={()=>setZoom(Math.min(1.5,zoom+.25))} disabled={zoom>=1.5}>放大</button>
        </div>
      </div>
      <div className="bridge-action">
        {example&&line?<div className="bridge-demo">
          <h3>{example.index===0?'达标示范':'对照变化'} · 第 {path.length} 手 / 共 {line.moves.length} 手</h3>
          <p role="status">{example.step===0?'原图。先预测第一手。':example.step===line.moves.length?line.text:'下一手轮到'+sideName(state.toPlay)+'方，先猜对手的回应。'}</p>
          <div className="bridge-row">
            <button type="button" disabled={example.step===0} onClick={()=>changeExample({...example,step:example.step-1})}>上一步</button>
            <button type="button" disabled={example.step===line.moves.length} onClick={()=>changeExample({...example,step:example.step+1})}>下一步</button>
            <button type="button" onClick={()=>changeExample(null)}>回到我的试下</button>
          </div>
        </div>:<>
          <h3>{!history.length?'找出第一手':history.length===1?'继续试下对方的回应':'自由试下 · 不再判题'}</h3>
          <p role="status">{limit?'已试下 16 手，可以撤回或重来。':sideName(state.toPlay)+'方'+(selection?'已选 '+label(selection):'选一个交叉点，确认后才落子。')}</p>
          <div className="bridge-row">
            <button type="button" className="bridge-submit" disabled={!selection||limit} onClick={submit}>{history.length?'落子试下':'落子并核对'}</button>
            <button type="button" disabled={!history.length} onClick={()=>{setHistory(history.slice(0,-1));select(null);report('');}}>撤回一手</button>
            <button type="button" onClick={reset}>重来并隐藏提示</button>
          </div>
          {error&&<p role="alert" className="bridge-alert">{error}</p>}
          {result&&<div role="status" className="bridge-verdict" data-met={result.met}>
            <strong>{result.met?'本手达成目标':'这手合法，尚未达成目标'}</strong>
            <p>{result.detail}</p>
            {advice&&<button type="button" onClick={()=>setPoint(advice)}>选中应手 {label(advice)}</button>}
          </div>}
        </>}

        {!!last&&<div className="bridge-readout" aria-live="polite">
          <p>{path.map(t=>moveName(t.nextState)).join(' → ')}</p>
          <p>{last.event.captured.length?'本手提走 '+last.event.captured.map(label).join('、')+'，共 '+last.event.captured.length+' 子。':'本手没有提子。'}</p>
          <BlockList state={state} points={scene.targets} side="B"/>
          {!!scene.support.length&&<BlockList state={state} points={scene.support} side="W"/>}
        </div>}
        <div className="bridge-row bridge-help">
          <button type="button" aria-expanded={hintCount>0} disabled={hintCount===3}
            onClick={()=>hints(hintCount+1)}>{hintCount<3?'提示 '+(hintCount+1)+' · '+hintNames[hintCount]:'提示已展开'}</button>
          {hintCount>0&&<button type="button" onClick={()=>hints(0)}>收起提示</button>}
        </div>
        {hintCount>0&&<ol className="bridge-hints">{scene.hints.slice(0,hintCount).map(h=><li key={h}>{h}</li>)}</ol>}
        <div className="bridge-row">
          {scene.examples.map((_,index)=><button key={index} type="button" aria-pressed={example?.index===index}
            onClick={()=>changeExample({index,step:1})}>{index===0?'看达标示范':'看另一种下法'}</button>)}
        </div>
        {(history.length>0||example)&&<p className="bridge-transfer"><strong>再想一步　</strong>{scene.transfer}</p>}
      </div>
    </div>
    <p className="bridge-fine">每张图从新的教学局面开始，更早的棋谱未知。放大时可在棋盘内左右滑动。只有第一手核对目标，之后由你和伙伴交替试下。切图后本图试下会清空，不影响真实对局。</p>
  </section>;
}

function BlockList({state,points,side}:{state:GameState;points:Coord[];side:'B'|'W'}){
  const {blocks,missing}=inspect(state,points,side);
  const coord=(at:Coord)=>displayCoord(at,state.size);
  return <>
    {missing.length>0&&<p>{sideName(side)}目标 {missing.map(coord).join('、')} 已离开原位。</p>}
    {blocks.map(b=><p key={coord(b.stones[0])}>
      {sideName(side)} {coord(b.stones[0])} 所在块 · {b.stones.length} 子 · {b.liberties.length} 气
      {'　'}{b.liberties.map(coord).join('、')}
    </p>)}
  </>;
}
