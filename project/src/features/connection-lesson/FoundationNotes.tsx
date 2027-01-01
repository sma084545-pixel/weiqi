import {useState} from 'react';
import './connection.css';

type QuickCheck = {
  question:string;
  answers:readonly [string,string,string];
  correct:0|1|2;
  reasons:readonly [string,string,string];
};
type MiniLesson = {
  title:string;
  idea:string;
  checks:readonly [QuickCheck,QuickCheck];
  share:string;
  link:[string,string];
};

export const foundations:Record<number,MiniLesson> = {
  1:{
    title:'从一颗棋走到一整块',
    idea:'棋子放在交叉点。沿棋盘线走一格，直接挨着棋子的空点叫气（liberty）。同色棋子横竖相邻时连成一块，共用这块棋的气。',
    checks:[
      {question:'上图里黑子在 C3。下列哪一个点不能算它的气？',
       answers:['C4','D4','B3'],correct:1,
       reasons:['C4 在 C3 的正上方，是气。找找需要拐弯才能到的点。','从 C3 到 D4 要走两段线。它是斜邻，不在四口气之内。','B3 是 C3 的左邻。看看另外两处中哪一个与 C3 不在同一行或列。']},
      {question:'再摆一颗黑棋在 C4。两子连成一块后有几口气？',
       answers:['4 口','8 口','6 口'],correct:2,
       reasons:['原来 C4 这口气被占掉了，但新子也带来了 B4、D4、C5 三个出口。','两颗棋互相占着对方原先的一口气，不能直接把两个四相加。','沿外围走一圈，B3、C2、D3、D4、C5、B4，各只计一次。']}
    ],
    share:'两人分别把单子移到边和角。数气时，每少一条可走的方向，就指给对方看。',
    link:['#/learn/liberties','在气实验室圈出答案']
  },
  2:{
    title:'先看整块，再决定能不能提',
    idea:'一块棋只剩一口气时处于打吃（atari）。对手收掉最后一口气，这一整块就会被提走（capture）。先处理被提的对方棋，再查自己有没有气。',
    checks:[
      {question:'图中 C3 这颗白棋被黑棋围住了三面。白棋整块还剩几口气？',
       answers:['3 口','1 口','0 口'],correct:0,
       reasons:['沿 C3 往上还连着 C4。B4、C5、D4 都是这两颗白棋共用的气。','C4 已经放着白棋，不是空点。试着从 C4 继续向外数。','只检查 C3 就会漏掉 C4 的三个空邻点。']}
      ,{question:'假设黑下 B4，白去远处，黑再下 D4。此时白能怎样立即增加气？',
       answers:['走 A1','走 C5','现在已经被提走了'],correct:1,
       reasons:['A1 离目标太远，黑下一手仍可从 C5 提掉白棋。','白从最后一气 C5 向上延长，接到边上后得到 B5、D5 两口新气。','两颗白子只剩 C5 一气，轮到白仍可以应对。']}
    ],
    share:'开一轮首提游戏。第一次提子时停下来，分别说说首提游戏和完整对局接下来会怎样。',
    link:['#/play/partner','和伙伴试试首提游戏']
  },
  3:{
    title:'下完最后一手，还要一起确认',
    idea:'空处仍有争夺时，可以继续走。轮到你也可以停一手（pass）。双方连续停手后一起检查死子和中立点，意见不同时恢复对弈，已走过的局面仍然有效。',
    checks:[
      {question:'上图黑白各站了一边。若双方连续停手，下一步做什么？',
       answers:['按左右各一半直接平分','比较累计提子','核对死子、中立点和是否需要继续'],correct:2,
       reasons:['左右两侧仍连着大片空区，肉眼画的中线没有围住空点。','提子数是对局过程记录，不能额外加入面积分。','两停后进入确认。若双方对某块的死活有分歧，就恢复对弈，实际演示。']},
      {question:'另看一个已确认的九路例子。黑有 24 颗活子、17 个围空，白有 25 颗活子、15 个围空，贴目 0。白曾提五子，结果如何？',
       answers:['黑多 1 点','白多 4 点','双方相同'],correct:0,
       reasons:['黑 41，白 40，正好合计 81 个交叉点。白已提走的五子不能再加一次。','把白提掉的五子又加了一次。这里按盘上的活子和围空计算面积。','白有一颗活子优势，黑多两个围空。把各自的活子与围空合起来再比较。']}
    ],
    share:'同伴先说停手理由，另一人找还有价值的一手。若有争议，先在棋盘上走出来。',
    link:['#/learn/endgame','试试何时可以停手']
  },
  4:{
    title:'对方能占住哪条路？',
    idea:'连接（connection）指同色棋子沿横竖方向相接。切断（cut）会阻碍对手联络，但占到一个断点并不保证一直能分开对手。',
    checks:[
      {question:'上图的黑 B4 和 D4 要在一手内实连，应走哪里？',
       answers:['C5','C4','B3'],correct:1,
       reasons:['C5 离两颗黑棋都是斜邻。需要同时与两边直接挨着的空点。','B4、C4、D4 在同一行，中间没有空隙，三子已成一块。','B3 只接住左边，右边 D4 仍然分开。']},
      {question:'若白抢先走 C4，这一手说明了什么？',
       answers:['黑两颗棋都会被提','黑以后永远不能相接','原来的直接连接点被占，黑要另想办法'],correct:2,
       reasons:['黑 B4、D4 周围各自还有空点，不能当场提走。','白只堵住了眼前的一条路。上方还有空间，后面的着法会改变局面。','黑不能再走 C4，需要尝试绕路或处理断子。白 C4 与 C3 已经连在一起。']}
    ],
    share:'一人执白先阻断，一人执黑先接住。把其中一颗棋改成斜邻，再比较有几条路。',
    link:['#/learn/connection','在专题里交换攻守']
  },
  5:{
    title:'空了一格，能当几只眼？',
    idea:'被本方可靠保护的独立空区可以成为眼（eye）。同一块棋有两个独立真眼，是基础活形。看见一个空点时，还要检查外围是否真的连通、对方吃入能否提子。',
    checks:[
      {question:'图上这圈黑棋围住中心 C3。仅看内部，能数到几片独立空区？',
       answers:['一片','两片','四片'],correct:0,
       reasons:['中心只有一片独立空区。外面仍有气，单凭这张图也不能断言黑棋必死。','从不同方向都挨着 C3，仍然是同一个位置。','四颗正邻黑子守着同一个空点。守住它的棋子数不是眼数。']},
      {question:'若外围所有气都被白棋封住，C3 成为整圈黑子唯一的气，白再走 C3 会怎样？',
       answers:['白必定自杀','白先提掉整圈黑棋','白必须先停手'],correct:1,
       reasons:['要先检查对方有没有被提掉。提走相邻棋子后，白就有新的气。','白占最后一气，八颗黑子一起离盘，C3 这颗白子因此有了出口。','没有必须先停手的要求。白可直接核对填入后能否提子。']}
    ],
    share:'换成两个受同一大块保护的独立真眼。让同伴试着填第一只眼，解释为什么另一只眼会改变结果。',
    link:['#/learn/life','对照真眼、假眼和两眼']
  },
  6:{
    title:'把下一手讲给同伴听',
    idea:'在十三路上先扫一遍四角、四边和中间。为自己的下一手定一个具体目标，预想对手最有力的回应，再比较第二种计划。',
    checks:[
      {question:'看上图两方角上的棋。哪一种提议更方便同伴在盘上验证？',
       answers:['黑棋肯定赢了','棋子多的一边一定好','黑想从左上向右展开，请白试着限制它'],correct:2,
       reasons:['当前还没有形成明确终局，不能直接报胜负。','子数只告诉我们摆了几颗棋。还要考虑方向、连接和安全。','黑的计划有方向，白也有回应任务。可以交换执色，比较选择造成的变化。']},
      {question:'同伴下了你没有预料到的一手，怎么办？',
       answers:['检查它威胁了哪块棋，再决定是否改计划','照着自己的原计划下完','要求对方只能走参考线'],correct:0,
       reasons:['先看双方的气和断点，再比较继续原计划与应对的后果。','如果新的一手直接威胁要紧的棋块，要把这项代价加入比较。','参考线是一种示范。合法的新应手值得一起试，不必猜主持人的偏好。']}
    ],
    share:'一人负责提出两手候选，另一人替对方找反击。交换角色后，选一处判断变化最大的局面讲给大家听。',
    link:['#/learn/games','在完整棋局里预测下一手']
  }
};

function Question({check,index}:{check:QuickCheck;index:number}){
  const [choice,setChoice]=useState<number|null>(null);
  return <div className="entry-check">
    <h3>{index + 1}. {check.question}</h3>
    <div role="group" aria-label={check.question}>{check.answers.map((option,i)=>
      <button key={option} type="button" aria-pressed={choice===i}
        onClick={()=>setChoice(choice===i?null:i)}>{option}</button>
    )}</div>
    {choice!==null&&<p role="status" className="entry-reason"><strong>{choice===check.correct?'核对无误。':'再想一步。'}</strong>{check.reasons[choice]}</p>}
  </div>;
}

export function FoundationNotes({number}:{number:number}){
  const lesson=foundations[number];
  if(!lesson)return null;
  return <section className="entry-lesson" key={number} aria-label="入门课随堂练习">
    <p className="entry-eyebrow">看图想一想 · 第 {number} 课</p>
    <h2>{lesson.title}</h2><p>{lesson.idea}</p>
    {lesson.checks.map((check,i)=><Question key={check.question} check={check} index={i}/>)}
    <div className="entry-pair"><p><strong>换你来教　</strong>{lesson.share}</p><a href={lesson.link[0]}>{lesson.link[1]} →</a></div>
  </section>;
}
