import {advancedLessons,sceneById} from '../advanced-courses/data';
import type {StoneValue} from '../../core/content.generated';
import type {StageId} from './types';

export interface StageDefinition{
  id:StageId;number:number;title:string;goal:string;action:string;readiness:string;beginner:string;experienced:string;formalModule:string;formalAvailable:boolean;size:5|9|13;stones:readonly [number,number,'B'|'W'][];
}

export const STAGES:readonly StageDefinition[]=[
  {id:'STAGE-01',number:1,title:'从交叉点开始',goal:'认识交叉点、连接与气，给同一块棋数一次不重复的气。',action:'在气实验室先选棋块，再圈点或预测后验证。',readiness:'能说明斜角不连接，共享空点只算一次。',beginner:'先看单子，再看两子相连。',experienced:'比较连接前后，向同伴解释气集合怎样变化。',formalModule:'气实验室可以圈选空点，比较中心、边、角以及多颗棋的气。',formalAvailable:true,size:5,stones:[[2,2,'B']]},
  {id:'STAGE-02',number:2,title:'打吃、提子与吃子小游戏',goal:'认出一气并预测整块提走。',action:'先看 C3 上方是否还有相连的白子，再和伙伴轮流试一次首提。',readiness:'能解释先提子后获得气的合法着。',beginner:'从提单子和不会提子的对照开始，再尝试5路短局。',experienced:'比较同时提多块与自杀禁着，再直接尝试9路。',formalModule:'可先看提子演示，再同屏玩首提游戏。首提游戏提到第一颗棋就结束。',formalAvailable:true,size:5,stones:[[1,2,'W'],[2,1,'B'],[2,2,'W'],[2,3,'B'],[3,2,'B']]},
  {id:'STAGE-03',number:3,title:'完成一盘9路',goal:'理解轮流、停手、终局确认与面积。',action:'完成一盘尝试；有争议就恢复对弈。',readiness:'能区分进入确认和已经结束。',beginner:'默认贴目0，可在协助下确认。',experienced:'说明停手理由，并阅读较长重复限制。',formalModule:'可用六个终局算例核对围空与中立点，再到完整对局练习停手和确认。',formalAvailable:true,size:9,stones:[[2,2,'B'],[2,6,'W'],[4,3,'B'],[4,5,'W'],[6,2,'B'],[6,6,'W']]},
  {id:'STAGE-04',number:4,title:'连接与切断',goal:'找出两块棋实连的路，再让对手试着阻断。',action:'提出连接点，再让伙伴提出回应。',readiness:'能解释对手抢先占住一个点后，自己还有没有其他接法。',beginner:'少量棋子，允许摆回原形。',experienced:'比较两种候选点后的气与风险。',formalModule:'专题分为接通、攻守和实战取舍，黑白分别有先行任务，可与伙伴试下和回退。',formalAvailable:true,size:5,stones:[[1,1,'B'],[1,3,'B'],[2,2,'W'],[3,1,'W'],[3,3,'W']]},
  {id:'STAGE-05',number:5,title:'眼与基础死活',goal:'区分真眼、假眼与独立眼。',action:'先猜对方能否吃入，再按完整棋盘和当前轮次验证。',readiness:'能说明两个空点不等于两只眼，并说出结论所需条件。',beginner:'从 LIFE-001/002 的真眼与假眼对照开始。',experienced:'比较先手占关键点，并说明有限变化与通用死活判定的区别。',formalModule:'先对照真眼、假眼，再试着把一片空分成两只眼。',formalAvailable:true,size:5,stones:[[1,1,'B'],[1,2,'B'],[1,3,'B'],[2,1,'B'],[2,3,'B'],[3,1,'B'],[3,2,'B'],[3,3,'B']]},
  {id:'STAGE-06',number:6,title:'自选挑战与13路',goal:'选择练习方式并说明计划与回应。',action:'合作讨论一道题，或尝试较大棋盘。',readiness:'先给出候选，再预测一手回应。能说出哪种变化让自己改了主意。',beginner:'选择一个候选，用一句话说明理由；也可继续9路。',experienced:'分析更深回应、尝试13路，或担任回应者。',formalModule:'可以先合作解题，或进入十三路实战。随时可以回到小盘再做比较。',formalAvailable:true,size:13,stones:[[3,3,'B'],[3,9,'W'],[9,3,'W'],[9,9,'B']]},
  ...advancedLessons.map(lesson=>{const position=sceneById(lesson.introSceneId)!.position;return {id:lesson.id as StageId,number:lesson.number,title:lesson.title,goal:lesson.goal,action:'观察情境、分步验证，再选择基础、挑战或综合练习。',readiness:'能用具体局面解释自己的计划；学习标记由你自己决定。',beginner:'选择一个候选并解释一句，可随时看提示。',experienced:'比较另一条应对及局面条件。',formalModule:`本课含${lesson.sceneIds.length}个互动场景，附逐题提示与同伴追问。`,formalAvailable:true,size:position.size as 5|9|13,stones:position.stones.map(s=>[s.row,s.col,s.color] as [number,number,'B'|'W'])};}),
];

export function stageBoard(stage:StageDefinition):StoneValue[][]{
  const board=Array.from({length:stage.size},()=>Array<StoneValue>(stage.size).fill(null));
  for(const [row,col,color] of stage.stones)board[row][col]=color;
  return board;
}
