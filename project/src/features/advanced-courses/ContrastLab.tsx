import {useMemo,useState} from 'react';
import {Board} from '../../components/Board';
import {displayCoord,parseCoord} from '../../core/coordinates';
import {getLiberties,startGame,tryMove,type BoardMarker,type Color,type GameState,type Position} from '../../core/rules';
import {sceneById} from './data';

type Experiment = {
  number:number;
  original:string;
  edit:{at:string;from:Color|null;to:Color|null}|{turn:'W'};
  question:string;
  labels:[string,string];
  watch:string;
  line:string;
  alternate?:string;
  results:[string,string];
  compare:string;
};

export const experiments:Experiment[]=[
  {
    number:7,original:'ADV-07-04',edit:{at:'C2',from:'B',to:null},
    question:'同样从上面接，能不能顺便提掉中间的白子？',
    labels:['保留 C2 黑子','拿掉 C2 黑子'],watch:'C3',line:'D4 C3 C4',
    results:['白 C3 的最后一气恰好被黑 C4 收掉。','黑仍能在上方接通，白 C3 却有 C2 可用。'],
    compare:'试着把两件事分开说。黑能不能接通？白会不会被提？'
  },
  {
    number:8,original:'ADV-08-02',edit:{at:'F4',from:null,to:'W'},
    question:'如果追赶路上多出一颗白子，黑还能一直打吃吗？',
    labels:['途中没有援兵','在 F4 加一颗白子'],watch:'C7',line:'D7 C6 C5 D6 E6 D5 D4 E5 F5 E4',
    results:['白只有 E3、F4 两口气，黑下一手还能再打吃。','白 E4 接到援兵，从两口气变成三口。只收掉一口，暂时打吃不到。'],
    compare:'停在第十手切换两张图。阶梯路线没动，是哪几口气改变了？'
  },
  {
    number:9,original:'ADV-09-03',edit:{turn:'W'},
    question:'黑白各三气，换一方先走，哪一块先被提走？',
    labels:['黑先收白气','白先收黑气'],watch:'C5',line:'F6 B6 G5 B5 F4',alternate:'B6 F6 B5 G5 C4',
    results:['黑第五手抢先收掉 F4，提白两子。','白第五手抢先收掉 C4，提黑三子。'],
    compare:'双方按这两条线轮流收外气。比较第四手后各剩几气，再看第五手是谁的。'
  },
  {
    number:10,original:'ADV-10-01',edit:{at:'G8',from:'B',to:null},
    question:'同样从右边下 H7，可以提走中腹的白棋吗？',
    labels:['上方有黑 G8','上方 G8 留空'],watch:'G7',line:'H7',
    results:['白 G7 的四个方向都被封住，立即离盘。','白 G7 仍能从上方呼吸。这手只打吃了它。'],
    compare:'只看白棋孤零零的一颗，很容易把“能攻击”和“下一手就能提”混在一起。'
  },
  {
    number:11,original:'ADV-11-03',edit:{at:'D11',from:'W',to:null},
    question:'黑先抢角，白照旧从 C10 进攻。左上还能不能救？',
    labels:['左上遭三面包围','拿掉白 D11'],watch:'C11',line:'D4 C10',
    results:['黑抢了角，白马上提走 C11。','黑仍可向 D11 延长。黑若继续不管，白下一手仍可提。'],
    compare:'改变一口气就能多出一次应对机会。仍要比较两边的价值，不能由此认定抢角总是最好。'
  },
  {
    number:12,original:'ADV-12-03',edit:{at:'E6',from:null,to:'B'},
    question:'靠、扳、延伸以后，白还能照着刚才的例子在 E6 接住吗？',
    labels:['E6 仍然空着','黑已占 E6'],watch:'D6',line:'D7 D6 D8',
    results:['轮到白。E6 是空点，可以同时接上 D6、E7。','轮到白。E6 已经有黑子，不能重复落子，需重新照顾被隔开的两组白棋。'],
    compare:'棋谱走到第三手暂停。比较两处白棋的出路，再预测白的第四手。'
  }
];

function changedBoard(position:Position,edit:Experiment['edit']):Position{
  const id=position.id+'-COMPARE';
  if('turn' in edit)return {...position,id,toPlay:edit.turn};
  const at=parseCoord(edit.at,position.size);
  if(!at)throw Error('Outside board');
  const hit=(p:{row:number;col:number})=>at.row===p.row&&at.col===p.col;
  if((position.stones.find(hit)?.color??null)!==edit.from)throw Error('Contrast diagram no longer matches original');
  const stones=position.stones.filter(p=>!hit(p));
  if(edit.to)stones.push({...at,color:edit.to});
  return {...position,id,stones};
}

export function replayContrast(card:Experiment,side:0|1){
  const source=sceneById(card.original)!;
  const setup=side===1?changedBoard(source.position,card.edit):source.position;
  const initial=startGame(setup,{mode:'full-game',komi:0,gameId:'COMPARE-'+card.number+'-'+side});
  if(!initial.ok)throw Error(initial.error.code);
  const states=[initial.value];
  const sequence=side===1&&card.alternate?card.alternate:card.line;
  for(const point of sequence.split(' ')){
    const state=states[states.length-1];
    const at=parseCoord(point,state.size)!;
    const r=tryMove(state,{type:'place',at,color:state.toPlay});
    if(!r.ok)throw Error(card.original+' '+point+' '+r.error.code);
    states.push(r.value.nextState);
  }
  return states;
}

function comparisonFrames(card:Experiment){
  try{
    const first=replayContrast(card,0),second=replayContrast(card,1);
    return first.length===second.length?[first,second]:null;
  }catch{return null;}
}

function watchedBlock(state:GameState,card:Experiment){
  const at=parseCoord(card.watch,state.size)!;
  if(!state.board[at.row][at.col])return card.watch+' 为空点';
  const libs=getLiberties(state.board,at);
  if(!libs.ok)return null;
  return card.watch+' 所在块有 '+libs.value.length+' 气　'+libs.value.map(p=>displayCoord(p,state.size)).join('、');
}

function Trial({card,projector}:{card:Experiment;projector:boolean}){
  const frames=useMemo(()=>comparisonFrames(card),[card]);
  const [side,setSide]=useState<0|1>(0);
  const [step,move]=useState(0);
  const [expanded,expand]=useState(false);
  if(!frames)return <p role="alert">本组变化无法重放，仍可回到练习页核对原图。</p>;
  const last=frames[0].length-1;
  const current=frames[side][step];
  const mostRecent=current.lastMove;
  const markers:BoardMarker[]=[];
  if('at' in card.edit)markers.push({markerId:'condition',at:parseCoord(card.edit.at,current.size)!,kind:'group',label:'两图条件变化的位置'});
  if(mostRecent?.type==='place')markers.push({markerId:'recent',kind:'last-move',at:mostRecent.at,label:'本手落子'});
  return <section className="adv-contrast" aria-label="只换一个条件">
    <h3>只换一个条件</h3>
    <p>{card.question}</p>
    <div className="adv-contrast-grid" data-fit={!expanded}>
      <div>
        <Board label={card.labels[side]+' · 第 '+step+' 手'} size={current.size} board={current.board} selected={null}
          onSelect={()=>{}} mode="readonly" markers={markers} zoom={expanded?1.2:.8} resetViewKey={expanded?1:0} displayMode={projector?'projector':'standard'}/>
        <div role="group" aria-label="对照棋图视图">
          <button type="button" aria-pressed={expanded} onClick={()=>expand(!expanded)}>{expanded?'复位棋盘':'放大棋盘'}</button>
          {expanded&&<span>可在棋盘内滑动</span>}
        </div>
      </div>
      <div>
        <div role="group" aria-label="切换对照条件">
          {card.labels.map((label,i)=><button type="button" key={label} aria-pressed={side===i}
            onClick={()=>setSide(i===1?1:0)}>{label}</button>)}
        </div>
        <p className="adv-small-note">{'at' in card.edit?'方框标出两图的差异。':'起点的棋子完全一样，只交换先手。'}切换时保留步数。</p>
        <div className="adv-contrast-progress" role="group" aria-label="变化步数">
          <button type="button" disabled={step===0} onClick={()=>move(step-1)}>后退一手</button>
          <span>{step} / {last}</span>
          <button type="button" disabled={step===last} onClick={()=>move(step+1)}>前进一手</button>
          <button type="button" onClick={()=>move(step===last?0:last)}>{step===last?'回到起点':'直达对照点'}</button>
        </div>
        <div className="adv-contrast-readout" aria-live="polite">
          <strong>{mostRecent?.type==='place'?'第 '+step+' 手 · '+(mostRecent.color==='B'?'黑':'白')+' '+displayCoord(mostRecent.at,current.size):'起点 · '+(current.toPlay==='B'?'黑':'白')+'先'}</strong>
          <p>{watchedBlock(current,card)}</p>
          {step===last&&<><p>{card.results[side]}</p><p>{card.compare}</p></>}
        </div>
      </div>
    </div>
  </section>;
}

export function ContrastLab({number,projector=false}:{number:number;projector?:boolean}){
  const card=experiments.find(c=>c.number===number);
  return card?<Trial key={card.original} card={card} projector={projector}/>:null;
}
