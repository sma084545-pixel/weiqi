import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';

const require=createRequire(import.meta.url);
const {chromium,webkit}=createRequire(require.resolve('@playwright/test'))('playwright');
const [website,output]=process.argv.slice(2);
if(!website||!output)throw Error('Usage: node scripts/online-continuation-browser.mjs WEBSITE OUTPUT_DIR');
await mkdir(output,{recursive:true});
const base=new URL('./',website);
const publicSite=base.hostname.endsWith('.github.io');
const browsers=[];
const snapshots=new Map(),connections=new Set(),issues=[],checks=[];
let black,white;
const game=page=>page.getByTestId('online-game');
const button=(root,name)=>root.getByRole('button',{name,exact:true});
const cell=(root,row,col)=>root.getByRole('grid').first().locator(`[data-row="${row}"][data-col="${col}"]`);
const attr=(page,name,expected)=>page.waitForFunction(
  ([name,expected])=>document.querySelector('[data-testid="online-game"]')?.getAttribute(name)===String(expected),
  [name,expected]);
const count=(page,index)=>attr(page,'data-move-count',index);
const bothCount=index=>Promise.all([count(black,index),count(white,index)]);
const sharedRoom=page=>game(page).getAttribute('data-room');
const sharedRevision=page=>game(page).getAttribute('data-room-revision');
const panel=page=>page.getByRole('region',{name:'联机续弈邀请',exact:true});
const present=page=>page.locator('.online-seat').filter({hasText:'已连接'}).nth(1).waitFor();
const play=async(page,row,col,index)=>{
  await cell(page,row,col).click();
  await bothCount(index);
};

try {
  browsers.push(await chromium.launch(),await webkit.launch());
  black=await browsers[0].newPage({viewport:{width:1280,height:970}});
  white=await browsers[1].newPage({viewport:{width:920,height:900}});
  for(const page of [black,white]){
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>issues.push(error.message));
    page.on('websocket',socket=>{
      connections.add(socket.url());
      socket.on('framereceived',frame=>{
        if(typeof frame.payload!=='string')return;
        const message=JSON.parse(frame.payload);
        if(message.room?.record)snapshots.set(`${page===black?'B':'W'}:${message.room.code}`,message.room.record);
      });
    });
    await page.goto(new URL('#/play/online',base).href);
    await page.locator('.connection-badge').getByText('服务已连接',{exact:true}).waitFor({timeout:70000});
    assert.equal(await page.locator('.app-version').textContent(),'版本 0.30.0');
  }
  await black.getByLabel('联机棋盘尺寸').selectOption('5');
  await black.getByLabel('白方贴目').fill('1.5');
  await button(black,'创建房间').click();
  await black.getByText('你执黑',{exact:true}).waitFor();
  const originalCode=await sharedRoom(black);
  await white.getByLabel('输入房间码').fill(originalCode);
  await button(white,'加入房间').click();
  await white.getByText('你执白',{exact:true}).waitFor();
  await present(black);
  for(const [i,[row,col]] of [[0,1],[1,1],[1,0],[0,2],[2,1],[2,2],[4,4],[1,3],[1,2],[3,0],[4,3]].entries()){
    await play(i%2===0?black:white,row,col,i+1);
  }
  await button(white,'认输').click();
  await button(white,'确认认输').click();
  await bothCount(12);
  const source=snapshots.get('B:'+originalCode),revision=await sharedRevision(black);
  assert.equal(source.events.at(-1).type,'resign');
  assert.match(await white.locator('.online-result').innerText(),/黑方获胜/);
  checks.push('两种浏览器连接同一个真实房间，原局 12 步结束');

  await button(black,'打开交互复盘').click();
  const review=black.getByTestId('review-workspace');
  const slider=review.getByRole('slider',{name:'棋局滑动条',exact:true});
  await slider.press('End');
  for(let i=0;i<3;i++)await slider.press('ArrowLeft');
  await slider.press('Tab');
  const revisionLine=review.getByTestId('review-position');
  assert.equal(await slider.inputValue(),'9');
  assert.equal(await revisionLine.getAttribute('data-turn'),'W');
  assert.equal(await cell(review,3,0).getAttribute('data-stone'),'empty');
  const sendOffer=async()=>{
    const trigger=button(review,'从当前盘面继续');
    await trigger.click();
    const dialog=black.getByRole('dialog',{name:'从当前盘面继续',exact:true});
    try {await dialog.waitFor({timeout:5000});}
    catch(error){
      const state=await black.locator('dialog').evaluateAll(dialogs=>dialogs.map(item=>({open:item.open,title:item.querySelector('h1')?.textContent})));
      const active=await black.evaluate(()=>document.activeElement?.textContent?.slice(0,100));
      throw Error(`Continue dialog did not open: ${JSON.stringify({state,active,enabled:await trigger.isEnabled()})}. ${String(error)}`);
    }
    await dialog.getByRole('radio',{name:/邀请原对手联机续弈/}).check();
    await button(dialog,'发送续弈邀请').click();
    await button(review,'取消续弈邀请').waitFor();
    await button(panel(white),'确认续弈邀请').waitFor();
  };
  await sendOffer();
  await button(white,'收到原对手的续弈邀请 · 查看盘面').click();
  assert.equal(await panel(white).evaluate(node=>document.activeElement===node),true);
  assert.equal(await button(review,'加入新续弈房间').count(),0);
  const invitation=panel(white).getByRole('grid',{name:'续弈邀请盘面预览'});
  assert.equal(await invitation.locator('[data-row="1"][data-col="1"]').getAttribute('data-stone'),'empty');
  assert.equal(await invitation.locator('[data-row="1"][data-col="2"]').getAttribute('data-stone'),'B');
  assert.equal(await invitation.locator('[data-row="3"][data-col="0"]').getAttribute('data-stone'),'empty');
  await white.screenshot({path:join(output,'invite-received.png'),fullPage:true});
  await button(panel(white),'拒绝续弈邀请').click();
  await review.getByText('原对手已拒绝续弈邀请。',{exact:true}).waitFor();
  assert.equal(await button(review,'加入新续弈房间').count(),0);
  assert.equal(await sharedRoom(white),originalCode);
  await sendOffer();
  await button(panel(white),'确认续弈邀请').click();
  await button(review,'加入新续弈房间').waitFor();
  await button(panel(white),'加入新续弈房间').waitFor();
  assert.equal(await sharedRoom(black),originalCode);
  assert.equal(await sharedRoom(white),originalCode);
  checks.push('原对手核对第 9 手的盘面，拒绝保持原房，再次接受才建立新房');

  await button(review,'加入新续弈房间').click();
  await count(black,9);
  const newCode=await sharedRoom(black);
  assert.notEqual(newCode,originalCode);
  assert.equal(await sharedRoom(white),originalCode);
  await button(panel(white),'加入新续弈房间').click();
  await bothCount(9);
  await Promise.all([present(black),present(white)]);
  assert.equal(await sharedRoom(white),newCode);
  assert.equal(await black.getByText('你执黑',{exact:true}).count(),1);
  assert.equal(await white.getByText('你执白',{exact:true}).count(),1);
  await white.getByRole('heading',{name:'轮到白方',exact:true}).waitFor();
  assert.equal(await cell(white,3,0).getAttribute('data-stone'),'empty');
  assert.deepEqual(snapshots.get('W:'+newCode).events,source.events.slice(0,9));
  assert.equal(snapshots.get('W:'+newCode).komi,1.5);
  assert.equal(await button(white,'申请悔棋').isDisabled(),true);
  await cell(white,1,1).click();
  await white.getByText('这手会重现本局先前的棋子布局，请选择别处或停一手。',{exact:true}).waitFor();
  await bothCount(9);
  await play(white,3,4,10);
  assert.equal(await cell(black,3,4).getAttribute('data-stone'),'W');
  await play(black,4,3,11);
  await play(white,1,1,12);
  assert.equal(await cell(black,1,2).getAttribute('data-stone'),'empty');
  assert.equal(await cell(black,1,1).getAttribute('data-stone'),'W');
  await white.screenshot({path:join(output,'synchronized-continuation.png'),fullPage:true});
  checks.push('双方从第 9 手加入同一新房，保留黑白、贴目和白先；拦住立即回提，三手双向同步');

  await white.reload();
  await count(white,12);
  assert.equal(await sharedRoom(white),newCode);
  assert.equal(await cell(white,1,1).getAttribute('data-stone'),'W');
  for(const page of [black,white]){
    await button(panel(page),'返回原房间').click();
    await attr(page,'data-room',originalCode);
    assert.equal(await sharedRevision(page),revision);
    assert.match(await page.locator('.online-result').innerText(),/黑方获胜/);
    assert.deepEqual(snapshots.get(`${page===black?'B':'W'}:${originalCode}`),source);
  }
  await Promise.all([present(black),present(white)]);
  await button(panel(white),'加入新续弈房间').click();
  await attr(white,'data-room',newCode);
  await count(white,12);
  assert.equal(await cell(white,1,1).getAttribute('data-stone'),'W');
  checks.push('刷新恢复同一新房；双方返回原房核对棋谱、版本及胜负，再次进入新房能看到续弈着法');
  assert.deepEqual(issues,[]);
  if(publicSite)assert.deepEqual([...connections],['wss://weiqi-rooms.onrender.com/api/online/ws']);
  const report={schemaVersion:1,id:'ONLINE-REVIEW-CONTINUATION-BROWSER',revision:1,rulesetId:'GO-CLUB-AREA-1',
    status:'passed',website:base.href,programVersion:'0.30.0',browserEngines:browsers.map(browser=>`${browser.browserType().name()} ${browser.version()}`),
    connections:[...connections],originalEvents:source.events.length,inheritedEvents:9,newEvents:3,checks,issues};
  await writeFile(join(output,'browser-pass.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
}catch(error){
  for(const [name,page] of [['black',black],['white',white]])if(page){
    await page.screenshot({path:join(output,`failed-${name}.png`),fullPage:true}).catch(()=>{});
  }
  console.error(JSON.stringify({checks,issues,error:String(error)}));
  throw error;
}finally{
  await Promise.all(browsers.map(browser=>browser.close()));
}
