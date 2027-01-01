import {mkdir,readFile} from 'node:fs/promises';
import {expect,test,type BrowserContext,type Page} from '@playwright/test';
import {APP_VERSION} from '../../src/core/version';
const evidence='output/playwright/t16';
test.beforeAll(async()=>{await mkdir(evidence,{recursive:true});});

async function dbRows(page:Page){return page.evaluate(async()=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open('go-club-local',1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});return new Promise<{key:string;namespace:string;value:string}[]>((resolve,reject)=>{const request=db.transaction('records','readonly').objectStore('records').getAll();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});});}
async function waitReady(page:Page){await page.goto('/#/teacher/offline-data');await expect(page.getByRole('heading',{name:'离线与本机数据'})).toBeVisible();const button=page.getByRole('button',{name:'准备或重新核对离线资源'});if(await button.isEnabled())await button.click();await expect(page.getByRole('heading',{name:'已可离线'})).toBeVisible({timeout:20_000});}

test('legacy localStorage migrates once to IndexedDB and refresh restores progress',async({page})=>{
  await page.addInitScript(()=>{if(!sessionStorage.getItem('legacy-seeded')){localStorage.setItem('go-club:learning-progress:v1',JSON.stringify({schemaVersion:1,id:'LOCAL-LEARNING-PROGRESS',revision:2,rulesetId:'GO-CLUB-AREA-1',visitedModuleIds:['stage-05-guide'],stageMarks:{'STAGE-05':'practice'},recentModuleId:'stage-05-guide'}));sessionStorage.setItem('legacy-seeded','1');}});
  await page.goto('/#/home');await expect(page.getByRole('link',{name:/继续上次：眼与基础死活/})).toBeVisible();expect(await page.evaluate(()=>localStorage.getItem('go-club:learning-progress:v1'))).toBeNull();expect(await dbRows(page)).toEqual(expect.arrayContaining([expect.objectContaining({key:'go-club:learning-progress:v1',namespace:'progress'})]));await page.reload();await expect(page.getByRole('link',{name:/继续上次：眼与基础死活/})).toBeVisible();
});

test('full game is autosaved through the unified store and reopens after refresh',async({page})=>{await page.goto('/#/play/full-game');await page.getByRole('button',{name:'验证设置并开始对局'}).click();await page.locator('[data-row="0"][data-col="0"]').click();await expect(page.locator('.full-game-page')).toHaveAttribute('data-move-count','1');await page.waitForFunction(async()=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open('go-club-local',1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});return new Promise<boolean>(resolve=>{const request=db.transaction('records','readonly').objectStore('records').get('go-club:v1:LOCAL-T08-FULL-GAME');request.onsuccess=()=>resolve(Boolean(request.result));});});await page.reload();await expect(page.locator('.full-game-page')).toHaveAttribute('data-move-count','1');await expect(page.locator('[data-row="0"][data-col="0"]')).toHaveAttribute('data-stone','B');});

test('complete backup exports ids and revisions, while damaged restore does not overwrite',async({page})=>{await page.goto('/#/route/STAGE-05');await page.getByRole('button',{name:'还想练习'}).click();await page.goto('/#/teacher/offline-data');const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出完整备份'}).click();const item=await download,body=JSON.parse(await readFile((await item.path())!,'utf8'));expect(body).toMatchObject({schemaVersion:1,kind:'LocalBackup',rulesetId:'GO-CLUB-AREA-1',storageSchemaVersion:1});expect(body.records.some((row:{contentId:string|null;contentRevision:number|null})=>row.contentId==='LOCAL-LEARNING-PROGRESS'&&row.contentRevision!==null)).toBe(true);const before=await dbRows(page);await page.getByLabel('选择备份文件').setInputFiles({name:'damaged.json',mimeType:'application/json',buffer:Buffer.from('{"schemaVersion":9}')});await expect(page.getByText(/只支持 GO-CLUB-AREA-1 的本机备份主版本 1/)).toBeVisible();expect(await dbRows(page)).toEqual(before);});

test('a valid backup restores the original content id and revision atomically',async({page})=>{await page.goto('/#/route/STAGE-03');await page.getByRole('button',{name:'还想练习'}).click();await page.goto('/#/teacher/offline-data');const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出完整备份'}).click();const saved=await download,path=await saved.path(),body=await readFile(path!),parsed=JSON.parse(body.toString()) as {records:{key:string;value:string}[]},expected=JSON.parse(parsed.records.find(row=>row.key==='go-club:learning-progress:v1')!.value);await clearGroup(page,'学习进度与作答记录');expect((await dbRows(page)).some(row=>row.namespace==='progress')).toBe(false);await page.getByLabel('选择备份文件').setInputFiles({name:'valid-backup.json',mimeType:'application/json',buffer:body});await Promise.all([page.waitForEvent('load'),page.getByRole('button',{name:'确认用此备份替换本机记录'}).click()]);await expect(page.getByRole('heading',{name:'离线与本机数据'})).toBeVisible();const rows=await dbRows(page),record=rows.find(row=>row.key==='go-club:learning-progress:v1');expect(record).toBeTruthy();expect(JSON.parse(record!.value)).toEqual(expected);expect(expected).toMatchObject({id:'LOCAL-LEARNING-PROGRESS',stageMarks:{'STAGE-03':'practice'}});expect(Number.isInteger(expected.revision)).toBe(true);});

test('selective progress clear preserves draft records and formal content remains installed',async({page})=>{await page.goto('/#/route/STAGE-02');await page.getByRole('button',{name:'我会了'}).click();await page.goto('/#/teacher/editor');await page.getByRole('button',{name:/数气模板/}).click();await page.getByRole('button',{name:'保存草稿'}).click();await page.goto('/#/teacher/offline-data');await clearGroup(page,'学习进度与作答记录');await expect(page.getByText(/社团原题 30 道、拓展题 623 道与 6 个终局在同一离线资源包中/)).toBeVisible();const rows=await dbRows(page);expect(rows.some(row=>row.namespace==='progress'||row.namespace==='attempts')).toBe(false);expect(rows.some(row=>row.namespace==='drafts')).toBe(true);await page.goto('/#/teacher/editor');await expect(page.locator('.draft-list')).toContainText('数气模板');});

test('prepared app and formal puzzle catalog work after network is actually disabled',async({page,context})=>{await waitReady(page);await context.setOffline(true);await page.reload();await expect(page.getByRole('heading',{name:'离线与本机数据'})).toBeVisible();await page.goto('/#/challenges');await expect(page.getByRole('heading',{name:'653 道可选'})).toBeVisible();await page.screenshot({path:`${evidence}/offline-ready-1280.png`,fullPage:true});
 await page.goto('/#/learn/endgame')
 await page.getByRole('button',{name:/^C\s+黑 C3/}).click()
 await expect(page.getByText(/判断正确/)).toBeVisible()
 await page.goto('/#/learn/games/13')
 await page.getByRole('button',{name:'第 127 手'}).click()
 await page.getByRole('button',{name:'查看原谱与思路'}).click()
 await expect(page.locator('.study-note[role=status]')).toContainText('K11')
 await page.goto('/#/learn/club')
 await expect(page.getByRole('heading',{name:'围棋与我们'})).toBeVisible()
 await context.setOffline(false);});

test('first offline reload without a completed cache shows the honest recovery page',async({browser})=>{const context:BrowserContext=await browser.newContext();const page=await context.newPage();await page.goto('/#/home');await page.evaluate(()=>navigator.serviceWorker.ready);await page.evaluate(async version=>{const response=await fetch('./offline.html'),names=await caches.keys();const key=names.find(name=>name.startsWith('go-club-offline-'+version+'-'));if(!key)throw Error('Missing cache for current assets');for(const name of names)await caches.delete(name);const cache=await caches.open(key);await cache.put(new URL('./offline.html',location.href).href,response);await cache.put(new URL('./__offline_status__',location.href).href,new Response(JSON.stringify({ready:false,version,cachedCount:0}),{headers:{'Content-Type':'application/json'}}));},APP_VERSION);await context.setOffline(true);await page.reload();await expect(page.getByRole('heading',{name:'这台设备还没有完整离线资源'})).toBeVisible();await context.setOffline(false);await context.close();});

test('blocked browser storage gives a recoverable message and keeps the page usable',async({browser})=>{const context=await browser.newContext();await context.addInitScript(()=>{Object.defineProperty(window,'indexedDB',{value:undefined});const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key.startsWith('go-club:'))throw new DOMException('Quota exceeded','QuotaExceededError');return original.call(this,key,value);};});const page=await context.newPage();await page.goto('/#/route/STAGE-01');await page.getByRole('button',{name:'我会了'}).click();await expect(page.getByText(/本机学习记录暂时无法读取或保存/)).toBeVisible();await expect(page.getByRole('heading',{name:/从交叉点开始/})).toBeVisible();await context.close();});

for(const width of [360,768,1280])test(`${width}px offline management has no page overflow`,async({page})=>{await page.setViewportSize({width,height:900});await page.goto('/#/teacher/offline-data');await expect(page.getByRole('heading',{name:'离线与本机数据'})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:`${evidence}/${width}-offline-data.png`,fullPage:true});});

const learnKey='go-club:learning-progress:v1';
async function clearGroup(page:Page,name:string){
  await page.getByRole('button',{name,exact:true}).click();
  await page.getByRole('button',{name:'确认清除该范围'}).click();
  await expect(page.locator('.offline-notice')).toContainText('已清除“'+name+'”');
}

test('cleared course marks stay removed across hash navigation and visits after invalid legacy data',async({page})=>{
  await page.addInitScript(()=>{
    if(!sessionStorage.getItem('invalid-seeded')){
      localStorage.setItem('go-club:learning-progress:v1','invalid');
      sessionStorage.setItem('invalid-seeded','1');
    }
  });
  await page.goto('/#/route/STAGE-30');
  await expect(page.getByText(/本机学习记录格式无法识别/)).toBeVisible();
  expect((await dbRows(page)).find(r=>r.key===learnKey)?.value).toBe('invalid');
  await page.goto('/#/teacher/offline-data');
  await clearGroup(page,'学习进度与作答记录');
  await page.goto('/#/route/STAGE-30');
  await page.getByRole('button',{name:'还想练习'}).click();
  await expect(page.getByText(/本机学习记录格式无法识别/)).toHaveCount(0);
  const saved=(await dbRows(page)).find(r=>r.key===learnKey);
  expect(JSON.parse(saved!.value).extendedStageMarks).toEqual({'STAGE-30':'practice'});
  await page.goto('/#/teacher/offline-data');
  await clearGroup(page,'学习进度与作答记录');
  await page.goto('/#/home');
  await expect(page.locator('.progress-summary .empty-progress')).toBeVisible();
  await page.goto('/#/route/STAGE-13');
  await page.getByRole('button',{name:'我会了'}).click();
  const next=(await dbRows(page)).find(r=>r.key===learnKey);
  expect(JSON.parse(next!.value)).toMatchObject({visitedModuleIds:['stage-13-guide'],extendedStageMarks:{'STAGE-13':'learned'}});
  expect(JSON.parse(next!.value).extendedStageMarks).not.toHaveProperty('STAGE-30');
  await page.reload();
  await expect(page.getByRole('button',{name:'我会了'})).toHaveAttribute('aria-pressed','true');
  await page.goto('/#/route/STAGE-30');
  await expect(page.getByRole('button',{name:'还想练习'})).toHaveAttribute('aria-pressed','false');
});

test('course, endgame, club, game reader and notebook records survive backup and respect their clear groups',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const cardKey='go-club:full-game:studio:REPLAY-QUESTIONS:v1';
  await page.goto('/#/route/STAGE-13');
  await button('我会了').click();
  await page.goto('/#/route/STAGE-30');
  await button('还想练习').click();
  await page.goto('/#/learn/club');
  await button('选入备课').click();
  await page.goto('/#/learn/endgame');
  await button('所有变化的最终分差相同').click();
  await expect(page.getByText('已练 1 / 60')).toBeVisible();
  await page.goto('/#/learn/games/1');
  await button('下一步').click();
  await expect(page.getByLabel('原谱手数')).toHaveValue('1');
  await button('存入本机棋谱库并复盘').click();
  await expect(page).toHaveURL(/#\/play\/review\/[^/]+$/);
  await page.goto('/#/learn/notebook');
  await page.getByLabel('选择原局').selectOption({index:1});
  await page.getByLabel('先提出一个疑问').fill('若改从角上落子，下一手如何应对？');
  await page.getByRole('gridcell',{name:/^B2，/}).click();
  await page.getByRole('gridcell',{name:/^C3，/}).click();
  await button('加入训练本').click();
  await expect(page.getByRole('heading',{name:'我的训练卡 · 1'})).toBeVisible();
  await page.goto('/#/teacher/offline-data');
  const download=page.waitForEvent('download');
  await button('导出完整备份').click();
  const data=await readFile((await (await download).path())!);
  const {records}=JSON.parse(data.toString()) as import('../../src/core/unified-persistence').LocalBackup;
  const marks=JSON.parse(records.find(row=>row.key===learnKey)!.value);
  expect(marks.extendedStageMarks).toEqual({'STAGE-13':'learned','STAGE-30':'practice'});
  for(const id of ['CLUB-ACTIVITIES','ENDINGS-SET','STUDY-01']) {
    expect(records.find(row=>row.contentId===id)).toMatchObject({namespace:'progress',contentRevision:1});
  }
  expect(records.find(row=>row.key===cardKey)).toMatchObject({namespace:'games',contentId:'REPLAY-QUESTIONS',contentRevision:1});
  await clearGroup(page,'学习进度与作答记录');
  const kept=await dbRows(page);
  expect(kept.filter(row=>row.namespace==='progress')).toEqual([]);
  expect(kept.filter(row=>row.namespace==='games')).toEqual(records.filter(row=>row.namespace==='games'));
  await page.goto('/#/learn/notebook');
  await button('移除').click();
  await button('确认移除这张卡').click();
  await page.reload();
  await expect(page.getByRole('heading',{name:'我的训练卡 · 0'})).toBeVisible();
  await expect(page.getByLabel('选择原局').locator('option')).toHaveCount(2);
  await page.goto('/#/teacher/offline-data');
  await clearGroup(page,'保存的对局与临时局面');
  expect((await dbRows(page)).filter(row=>row.namespace==='games')).toEqual([]);
  await page.getByLabel('选择备份文件').setInputFiles({name:'course-backup.json',mimeType:'application/json',buffer:data});
  await Promise.all([page.waitForEvent('load'),button('确认用此备份替换本机记录').click()]);
  await expect(page.getByRole('heading',{name:'IndexedDB 已就绪'})).toBeVisible();
  expect(await dbRows(page)).toEqual(records);
  await page.goto('/#/route/STAGE-13');
  await expect(button('我会了')).toHaveAttribute('aria-pressed','true');
  await page.goto('/#/route/STAGE-30');
  await expect(button('还想练习')).toHaveAttribute('aria-pressed','true');
  await page.goto('/#/learn/club');
  await expect(button('已选入备课')).toHaveAttribute('aria-pressed','true');
  await page.goto('/#/learn/endgame');
  await expect(page.getByText('已练 1 / 60')).toBeVisible();
  await page.goto('/#/learn/games/1');
  await expect(page.getByLabel('原谱手数')).toHaveValue('1');
  await page.goto('/#/learn/notebook');
  await expect(page.getByText('若改从角上落子，下一手如何应对？')).toBeVisible();
  await page.getByRole('link',{name:/第 1 步前/}).click();
  await button('重放上次试下 · 2 手').click();
  await expect(page.locator('.study-board [data-row="2"][data-col="2"]')).toHaveAttribute('data-stone','W');
  await button('退一手').click();
  await expect(page.locator('.study-board [data-row="2"][data-col="2"]')).toHaveAttribute('data-stone','empty');
  await button('对照原谱').click();
  await expect(page.locator('.study-board [data-row="2"][data-col="2"]')).toHaveAttribute('data-stone','B');
  await page.goto('/#/home');
  await button('清除本机进度').click();
  await button('确认清除').click();
  await expect(page.locator('.progress-summary .empty-progress')).toBeVisible();
  const remaining=await dbRows(page);
  expect(remaining.some(row=>row.key===learnKey)).toBe(false);
  expect(remaining.filter(row=>row.key.includes(':studio:'))).toEqual(records.filter(row=>row.key.includes(':studio:')));
});
