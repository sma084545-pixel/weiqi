import teachback from '../../../content/advanced-courses/teachback.json';

const lessonOpeners:Record<number,{look:string;first:string;partner:string}>={
  7:{look:'用一根手指沿黑棋的外沿走一圈。拐角处有没有一处空点被两颗棋同时挨着？',
     first:'从 B4 开始找气。换成三子直线后，看看原来重合的气去了哪里。',
     partner:'把整条直线移到盘边。换了位置，用“直线比空三角多一气”还能解释吗？'},
  8:{look:'从左上角白棋的两口气开始。假如黑先送出一子，白提掉它以后，白自己会剩几口气？',
     first:'在演示里停到白刚提子的一刻，指给同伴看刚刚腾出的空点。',
     partner:'把黑回提后的盘面与第一手后的盘面逐子比较。为什么这次允许回提？'},
  9:{look:'只跟踪中间紧挨着的黑三子、白两子。假定外墙固定，双方都不从外面救援。',
     first:'两人各管一块棋，用手指轮流指出对方的一口气，先说出第 5 手轮到谁。',
     partner:'保持棋子不动，换另一方先走。先预测结果，再用两条五手线验证。'},
  10:{look:'白在上边有三个相通的空点。黑在外面有两颗相连的棋，双方都可以有自己的计划。',
     first:'替白找一个能把内部空间分成两只眼的点，再替黑找一条向右展开的路。',
     partner:'设想白得到了两眼，黑得到了外侧连通。哪些收获能确认，哪些还需要下一步证明？'},
  11:{look:'先遮住棋盘下半部，找出白方下一手可以立刻做到的事。再看左下有没有值得抢的地方。',
     first:'给左上黑棋找一条安全出口。如果先走远处，白下一手会怎样？',
     partner:'提出一个愿意放弃左上黑子的理由，让同伴指出这笔交换还缺少什么证据。'},
  12:{look:'先在空棋盘上找四个角，再找每条边的中段。想象你和同伴即将开始一盘十三路棋。',
     first:'在角、边、中腹各选一点。只比较借盘边围空的便利程度，你想先从哪一处着手？',
     partner:'让伙伴先占一个角，比较占另一个角和靠近对方的目的。什么时候该暂停布局、先看弱棋？'}
};

export function LessonOpener({number}:{number:number}){
  const opener=lessonOpeners[number];
  if(!opener)return null;
  return <>
    <p>{opener.look}</p>
    <div className="split-guidance">
      <div><strong>刚接触这个主题</strong><span>{opener.first}</span></div>
      <div><strong>已有经验</strong><span>{opener.partner}</span></div>
    </div>
  </>;
}

export function TeachBack({sceneId}:{sceneId:string}){
  const prompt=teachback.prompts[sceneId as keyof typeof teachback.prompts];
  if(!prompt)return null;
  return <section className="adv-teachback" aria-label="换个条件再想想">
    <h4>换个条件再想想</h4>
    <p>{prompt.question}</p>
    <details><summary>说出理由后，展开核对</summary><p>{prompt.answer}</p></details>
  </section>;
}
