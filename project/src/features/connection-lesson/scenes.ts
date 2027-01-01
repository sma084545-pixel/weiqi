import type {Color,Coord,Position} from '../../core/content.generated';
import {parseCoord} from '../../core/coordinates';

export const chapters = ['找出接点','站到对手一边','接上以后再数气'] as const;
export type Aim =
  | {kind:'join'; liberties?:number; captures?:number}
  | {kind:'cut'; support?:string; liberties?:number}
  | {kind:'priority'};

type Card = {
  name:string;
  black:string;
  white:string;
  targets:string;
  question:string;
  aim:Aim;
  size?:5|9;
  clues:[string,string,string];
  examples:[string,string][];
  transfer:string;
};

export function coords(s:string,size:5|9):Coord[]{
  return s.trim().split(/\s+/).map(label=>{
    const p=parseCoord(label,size);
    if(!p)throw new Error('Invalid teaching coordinate '+label);
    return p;
  });
}

function card(index:number,data:Card){
  const id='BRIDGE-'+String(index).padStart(2,'0');
  const size=data.size??5;
  const identity={schemaVersion:1,revision:1,rulesetId:'GO-CLUB-AREA-1'} as const;
  const stones=(s:string,color:Color)=>coords(s,size).map(at=>({...at,color}));
  const position:Position={
    ...identity,id:'POS-'+id,kind:'Position',size,historyPolicy:'fresh-setup',history:null,
    toPlay:data.aim.kind==='cut'?'W':'B',
    stones:[...stones(data.black,'B'),...stones(data.white,'W')]
  };
  return {...identity,id,size,position,chapter:chapters[Math.floor((index-1)/5)],
    aim:data.aim,title:data.name,question:data.question,hints:data.clues,
    targets:coords(data.targets,size),
    support:data.aim.kind==='cut'&&data.aim.support?coords(data.aim.support,size):[],
    examples:data.examples.map(([line,text])=>({moves:coords(line,size),text})),
    transfer:data.transfer};
}
export type BridgeScene=ReturnType<typeof card>;

// Original teaching positions on complete boards. The first line meets the goal,
// the second contrasts a tempting alternative. The engine also checks unlisted moves.
export const connectionScenes=[
  card(1,{
    name:'隔着一格',black:'B3 D3',white:'B5 D1',targets:'B3 D3',aim:{kind:'join'},
    question:'黑先。把两颗三角黑子连成一整块，只用一手。',
    clues:['沿第三行从左边的黑子走向右边。','要在一手接通，新子须同时挨着两边。','在 C3 试一试，再从 B3 沿黑子一直走到 D3。'],
    examples:[
      ['C3','中间补齐后，黑棋可以沿第三行从左走到右。'],
      ['B2 C3','黑向下延长只接到 B3。白占中间后，一手直连的路被封住了。']],
    transfer:'如果白先落子，你会先挡哪里？把手指放在那个点，再找黑能否一手接通。'
  }),
  card(2,{
    name:'尖的两条路',black:'B4 C3',white:'D4 E2',targets:'B4 C3',aim:{kind:'join'},
    question:'黑先。两颗棋斜着相望，找一条路把它们实接起来。完成后试试另一种接法。',
    clues:['把两子想成一个小方格的两个对角。','其余两个角中，哪一个能沿横线和竖线分别接触两颗目标？','试 B3 和 C4。两条路都能把 B4 接到 C3。'],
    examples:[
      ['B3','黑从下方转弯，把一对斜邻连成了一块。C4 是另一个可用的拐角。'],
      ['A4 B3 C4','第一手向左延长，白堵了下路。此时再看上方，黑还有 C4 可以接。']],
    transfer:'让同伴假设白先占 C4。只堵住一个拐角，黑是否还有办法？'
  }),
  card(3,{
    name:'连上远端',black:'B5 B4 B3 D3 D2 D1',white:'C4 C2',targets:'B5 D1',aim:{kind:'join'},
    question:'黑先。标记在两条棋链的最远端，用一手把整条左链和右链接通。',
    clues:['从 B5 和 D1 分别沿本色棋子走，找到最靠近对方的一端。','新子不必挨着三角本身，只要同时接到两条链上。','观察 B3 和 D3 之间的 C3。上下有白子，左右仍能接黑。'],
    examples:[
      ['C3','中间靠住两条链的末端。即使两颗三角黑子相距很远，沿同色棋也能一路走通。'],
      ['A5 C3','黑从标记本身向左伸，未能接通整块。白反而通过 C3 接上了自己的两颗棋。']],
    transfer:'把两个三角分别换到 B4、D2，空隙的位置会改变吗？'
  }),
  card(4,{
    name:'三路汇合',black:'A3 B3 C4 D3 D2',white:'B5 E4 A1',targets:'A3 C4 D2',aim:{kind:'join'},
    question:'黑先。请一手连通三块黑棋，留意只接到其中两块的走法。',
    clues:['把左边、上方和右下的棋分别看成一组。','找同时在三组气点清单里的交叉点。','B3、C4 和 D3 都挨着 C3。'],
    examples:[
      ['C3','一颗子从三个方向把三块黑棋合成一块。'],
      ['B4 C3','黑 B4 只接了左、上两组，白 C3 能挡住原先的三路交汇点。']],
    transfer:'若只需要连接左边和上方，还有哪一个拐点也能用？'
  }),
  card(5,{
    name:'角上少一条路',black:'A5 A3 B3',white:'B5 C3 C2',targets:'A5 B3',aim:{kind:'join'},
    question:'黑先。角上的黑子只剩一口气，既要救它，又要与下面的黑块连上。',
    clues:['角上棋子只有两个盘内邻点。','B5 已经是白子。黑 A5 的最后一口能否同时靠住 A3？','沿 A 列向下补在 A4，随后给黑棋整块重新数气。'],
    examples:[
      ['A4','角子借下面的棋增加了气。盘边没有额外的出口，先把这一条路保住。'],
      ['B4 A4','黑 B4 看似靠近角子，实际只是斜邻。白 A4 随即提走 A5。']],
    transfer:'把角上的黑子换到中腹，再给它留一口外气。此时救它还会同样紧迫吗？'
  }),
  card(6,{
    name:'先抢中间',black:'B4 D4',white:'C3 B2 D2',targets:'B4 D4',aim:{kind:'cut'},
    question:'白先。不提走三角黑子，让黑下一手无法把两边立即接成一块。',
    clues:['先替黑找直接连接的点。','这颗白子最好还能挨着原有的白棋。','试白 C4，既能接到 C3，又挡住黑棋唯一的一手直连点。'],
    examples:[
      ['C4','黑 B4、D4 的中间已是白子。白这里只阻止了下一手直接相连。'],
      ['C5 C4','白靠近断点却没有占住它。黑 C4 接稳，从此一手不能分开这三子。']],
    transfer:'改执黑，想想若有几手时间，能否沿第五行逐渐绕过白的阻挡。'
  }),
  card(7,{
    name:'堵住另一个拐角',black:'B4 C3',white:'C4 D4 E2',targets:'B4 C3',aim:{kind:'cut'},
    question:'白先。两颗斜邻的黑棋有条路已被堵住。保留两黑，封住另一处直接连接点。',
    clues:['看 B4 和 C3 构成的小方格。','白 C4 已占一个角。找出黑仍能一次转弯接通的位置。','白 B3 同时挨着两黑，黑便没有一手实接的路。'],
    examples:[
      ['B3','两个拐角都已被白占据。还要照看这一颗切入的白子，不能据此宣布黑死。'],
      ['A4 B3','白从外面逼近，黑仍能从另一个角接上。']],
    transfer:'回到第 2 图，去掉白 C4 的帮助，白还可能一次堵住两条路吗？'
  }),
  card(8,{
    name:'连接就是切断',black:'C2 C4 E5',white:'B3 D3 A2',targets:'C2 C4',aim:{kind:'cut',support:'B3 D3'},
    question:'白先。一手接上方框标出的白棋，同时挡住黑棋的直接连接点。两黑都要留在盘上。',
    clues:['白棋想横着走通，黑棋想竖着走通。','找两条路径相交的位置。','白 C3 同时接 B3、D3，也挡住 C2 和 C4 的直连。'],
    examples:[
      ['C3','一手同时完成两件事。两颗白子现在相连，黑仍被分成两块。'],
      ['B4 C3','黑占住中心后局势反过来了，黑棋连通，白棋原来的直线路径被切开。']],
    transfer:'若黑先下，同一个点的作用如何改变？在实战里优先注意双方都需要的地方。'
  }),
  card(9,{
    name:'延长还是接回',black:'B4 D4 D3',white:'B5 A4 B3 C3',targets:'B4 D3',aim:{kind:'join',liberties:2},
    question:'黑先。左边的棋受到打吃。把它接回右边，整块至少留下两口气。',
    clues:['指出 B4 周围三个白色邻点。','沿唯一的出口看，哪一侧有同伴接应？','C4 向左接 B4、向右接 D4。接完后把右边原有的气也数进去。'],
    examples:[
      ['C4','从最后一气接回右边，整块同时用上了右侧的出口。'],
      ['D5 C4','右边加厚并没有给左边增加气。白 C4 可以先提走 B4。']],
    transfer:'若只观察 B4 周围，容易漏掉哪些新气？请同伴从最远的 D3 开始数。'
  }),
  card(10,{
    name:'接错一边也会被提',black:'B4 C3',white:'B5 A4 C5 D4 D3 C2',targets:'B4 C3',aim:{kind:'join',liberties:2},
    question:'黑先。两处都能连接两黑，但接好后至少要有两口气，才能避开下一手被提。',
    clues:['沿 B4 与 C3 的两个拐角分别检查外面是白子还是空点。','若从被白围住的一侧连，另外的拐角会不会成为全块唯一的气？','先试 B3。接好后还有 A3、B2 和 C4，再对照走 C4 的后果。'],
    examples:[
      ['B3','下方比上方宽，既能接通两黑，也保留足够的出口。'],
      ['C4 B3','黑确实连通了，但三子只剩 B3 一气。白占 B3 可以同时提掉三子。']],
    transfer:'回看第 2 图。都是斜邻，为什么这次不能只凭“能连上”选落点？'
  }),
  card(11,{
    name:'提掉中间的断子',black:'B4 B3 D4 D3 C5',white:'C4 E1',targets:'B4 D4',aim:{kind:'join',captures:1},
    question:'黑先。接通两侧三角黑棋，同时提掉至少一颗白子。',
    clues:['两黑之间已经有白子。不要试着把黑子压在上面。','找出白 C4 的最后一气，再检查它左右是什么颜色。','黑 C3 能接 B3、D3。落子后，原先 C4 上的白子还有气吗？'],
    examples:[
      ['C3','黑从下方接通，白 C4 随之被提掉。空出的 C4 给黑块增加了一口气。'],
      ['B2 C3','黑在左边延长，白从最后一气长出来，但仍只有 C2 一气。黑可以提子，却还没有接通两边。']],
    transfer:'上面 C5 那颗黑子也被自动接进来了吗？被提掉的白子所在点如今是空点。'
  }),
  card(12,{
    name:'看似没有气的接点',black:'B4 D4 B5 D5 B3 D3 C2',white:'C5 C3',targets:'B4 D4',aim:{kind:'join',captures:2},
    question:'黑先。尝试把两侧的黑棋连起来，并在同一手提掉两颗并未相连的白子。',
    clues:['分别数白 C5 和白 C3 的气。注意棋盘上边是真实边界。','两颗白棋最后的出口重合。落子后先提掉对方的无气棋，再数黑棋。','黑 C4 同时挨着两块白棋，也同时接触左右黑棋。'],
    examples:[
      ['C4','两个白块都只靠这一个点。黑走完后同时提去它们，这个接点是合法的。'],
      ['A4 E3','黑只向左长，白改去右边压缩空间。黑未能在第一手接通并提两子。']],
    transfer:'为何白不能直接走 C4 把自己两颗棋接住？两块相连后仍要检查是否有气。'
  }),
  card(13,{
    name:'多出两个出口',black:'B4 D4 B5 D5 B3',white:'C5 C3',targets:'B4 D4',aim:{kind:'cut',support:'C5 C3',liberties:2},
    question:'白先。少了两颗围堵的黑子。白要救回上方白子，与下方方框白子相连并至少有两气，也要阻碍两黑下一手直连。',
    clues:['与上一图相比，看 C2、D3 两个空点是谁的气。','白 C5 虽然只剩一气，却可以借另一颗白子向外走。','白 C4 把上下两子接通。C2 和 D3 留在整块白棋外围。'],
    examples:[
      ['C4','现在白棋可以合法接通，还挡住黑的直连点。外部两口气改变了这手的命运。'],
      ['C2 C4','白只向下走，黑抢到 C4。这次黑能提掉的是上方一颗白子。']],
    transfer:'若把 C2 和 D3 都填回黑子，同一手白 C4 是否仍合法？回上一图数两块白棋的气。'
  }),
  card(14,{
    name:'两条长链的窄门',size:9,black:'C5 D5 C6 D6 F5 G5 F6 G6',white:'C7 D7 C4 D4 B5 B6 F7 G7 F4 G4 H5 H6 E4',targets:'C6 G5',aim:{kind:'join',liberties:2},
    question:'黑先。两边各有四颗棋，连接之后整块还要至少保留两口气。',
    clues:['暂时忽略外围大片空地。沿左右两块的边缘各自找出口。','中间有两个接法。下面的点挨着白子，上面的点还通向一个空交叉点。','试 E6，保留 E7 和 E5；若 E5 先被黑自己占去，再算还剩几气。'],
    examples:[
      ['E6','九颗棋连通了，既有向上的 E7，也还留着 E5。'],
      ['E5 E6','黑误走 E5，白 E6 一下提走九颗。连接会把整块的命运绑在一起。']],
    transfer:'若拿走 E4 的白棋，黑接 E5 后会多出哪一口气？两条路还会有相同的危险吗？'
  }),
  card(15,{
    name:'先接哪一处',size:9,black:'B7 D7 F4 G3',white:'B8 B6 A7 D6 H5 C2',targets:'B7 D7 F4 G3',aim:{kind:'priority'},
    question:'黑先。四颗三角黑子分布在两地。先接通其中两颗，并确保四个目标所在的每一块都有至少两口气。',
    clues:['先找到所有目标中唯一只剩一口气的那一颗。','右下有两种拐弯接法。若先走那里，左上能不能撑过白的下一手？','黑 C7 把 B7 接回 D7。右下 F4、G3 各自还有多口气，可以稍后再比较。'],
    examples:[
      ['C7','左上目标借 D7 脱离打吃，其余目标暂时都还有两口以上的气。'],
      ['F3 C7','右下的确接上了。白却能马上从 C7 提走左上的 B7，黑没有保护好全部目标。']],
    transfer:'让伙伴只看左半盘，你只看右半盘。交换判断后，选出值得先花一手的地方，并说出理由。'
  })
];
