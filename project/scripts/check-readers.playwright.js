async page => {
 const base = page.url().split('/#')[0];
 if(!base.startsWith('http://127.0.0.1:')) throw Error('Use a local preview profile');
 const button = name => page.getByRole('button',{name,exact:true});
 const issues=[];
 page.on('pageerror',e=>issues.push(e.message));
 const items=[];
 for(let i=1;i<=15;i++){
   await page.goto(base+'/#/learn/games/'+i);
   await page.getByText(new RegExp('^第 '+i+' 盘')).first().waitFor();
   const stop=page.locator('[aria-label="精讲节点"] button');
   const numbers=(await stop.allTextContents()).map(s=>Number(s.match(/\d+/)[0]));
   if(numbers.length<5)throw Error('Missing questions in game '+i);
   for(const [j,hand] of numbers.entries()){
     await stop.nth(j).click();
     const at=Number(await page.getByLabel('原谱手数').inputValue());
     if(at!==hand-1)throw Error('Mismatched prompt at game '+i+' hand '+hand);
     await button('查看原谱与思路').click();
     if(!(await page.locator('.study-note[role=status]').innerText()).includes('第 '+hand+' 手'))throw Error('Mismatched answer');
   }
   await button('末尾').click();
   await page.getByText('到达谱末').waitFor();
   items.push(numbers.length);
 }
 const routes=[];
 for(let i=0;i<12;i++){
   await page.goto(base+'/#/learn/club');
   await page.getByLabel('选择社团专题').selectOption(String(i));
   const link=page.getByRole('link',{name:/打开配套活动/});
   const target=await link.getAttribute('href');
   await link.click();
   await page.waitForURL('**/'+target);
   await page.locator('main h1').first().waitFor();
   if(await page.locator('.recovery-page').count())throw Error('Invalid destination '+target);
   routes.push([target,await page.locator('main h1').first().innerText()]);
 }
 if(issues.length)throw Error(issues.join(','));
 return {games:items.length,stops:items.reduce((a,b)=>a+b,0),routes};
}
