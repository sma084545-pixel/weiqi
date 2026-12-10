// Open the locally built room server in playwright-cli before running this script.
async page => {
  const browser=page.context().browser();
  const base=new URL(page.url()).origin;
  const contexts=await Promise.all([browser.newContext(),browser.newContext()]);
  const [black,white]=await Promise.all(contexts.map(context=>context.newPage()));
  const button=(root,name)=>root.getByRole('button',{name,exact:true});
  const board=(root,row,col)=>root.locator('.shared-board').first().locator(`[data-row="${row}"][data-col="${col}"]`);
  const count=(root,total)=>root.waitForFunction(n=>document.querySelector('[data-testid="online-game"]')?.dataset.moveCount===String(n),total);
  const errors=[];
  const roomActions=[];
  for(const current of [black,white]){
    current.setDefaultTimeout(12_000);
    current.on('pageerror',error=>errors.push(error.message));
    current.on('websocket',socket=>socket.on('framesent',frame=>{
      if(typeof frame.payload!=='string')return;
      const data=JSON.parse(frame.payload);
      if(data.type==='act')roomActions.push(data.action.type);
    }));
  }
  const assert=(condition,message)=>{if(!condition)throw Error(message);};
  try{
    await black.goto(base+'/#/play/online');
    await black.getByLabel('联机棋盘尺寸').selectOption('5');
    await button(black,'创建房间').click();
    await black.getByText('你执黑',{exact:true}).waitFor();
    const code=await black.getByLabel('当前房间码').inputValue();
    await white.goto(base+'/#/play/online');
    await white.getByLabel('输入房间码').fill(code);
    await button(white,'加入房间').click();
    await white.getByText('你执白',{exact:true}).waitFor();
    for(const [player,row,col,index] of [[black,1,0,1],[white,0,0,2],[black,0,1,3],[white,4,4,4]]){
      await board(player,row,col).click();
      await Promise.all([count(black,index),count(white,index)]);
    }
    await button(black,'认输').click();
    await button(black,'确认认输').click();
    await white.locator('.online-result').waitFor();
    await count(black,5);
    const before=roomActions.length;
    const slider=black.getByRole('slider',{name:'棋局滑动条',exact:true});
    await slider.fill('2');
    await button(black,'从当前盘面继续').click();
    const chooser=black.getByRole('dialog',{name:'从当前盘面继续'});
    assert(await chooser.getByRole('radio',{name:/双人续弈/}).isChecked(),'online review defaults to local pair');
    await button(chooser,'开始双人续弈').click();
    const review=black.getByTestId('review-workspace');
    await review.getByText('双人续弈 1',{exact:true}).first().waitFor();
    await board(review,3,0).click();
    await black.waitForFunction(()=>document.querySelector('[data-testid="review-position"]')?.dataset.index==='3');
    const active=black.getByTestId('review-position');
    assert(await active.getAttribute('data-turn')==='W','branch inherits the room turn at step 2');
    assert(await board(review,0,0).getAttribute('data-stone')==='W','historical white stone is present in local branch');
    assert(await board(white,0,0).getAttribute('data-stone')==='empty','online result remains unchanged');
    assert(roomActions.length===before,'local continuation emits no room action');
    const id=await review.getAttribute('data-source-id');
    await button(review,'返回主线').click();
    await black.waitForFunction(()=>document.querySelector('[data-testid="review-position"]')?.dataset.index==='2');
    await button(black,'返回原对局（第 2 步）').click();
    await Promise.all([count(black,5),count(white,5)]);
    const original=await white.locator('.online-result').innerText();
    assert(original.includes('白方获胜'),'other tab retains original winner');
    await black.goto(base+'/#/play/review/'+id);
    await black.getByTestId('review-workspace').getByRole('button',{name:/双人续弈 1/}).waitFor();
    assert(roomActions.length===before,'reopening a saved local review emits no room action');
    assert(errors.length===0,errors.join('\n'));
    return {status:'passed',roomActionsBeforeLocalBranch:before,roomActionsAfterLocalBranch:roomActions.length,
      originalMoves:5,sourceWinner:'W',localBranchStep:3,storedReviewId:id,errors};
  } finally {await Promise.all(contexts.map(context=>context.close()));}
}
