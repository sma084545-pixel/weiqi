import {test,expect} from '@playwright/test';

for(const width of [360,768,1280]){
  test('entry exercises, cut and reply, compare at '+width+'px',async({page})=>{
    test.setTimeout(60000);
    const errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({reducedMotion:'reduce'});
    const noOverflow=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for(const i of [1,2,3,5,6,4]){
      await page.goto('/#/route/STAGE-0'+i);
      await expect(page.locator('.entry-eyebrow')).toContainText('第 '+i+' 课');
      const panel=page.locator('.entry-check');
      await expect(panel).toHaveCount(2);
      await panel.first().getByRole('button').first().click();
      await expect(panel.first().getByRole('status')).toBeVisible();
      await noOverflow();
    }
    await page.getByRole('link',{name:'进入连接与切断专题'}).click();
    const box=page.locator('[data-bridge]');
    await expect(box).toHaveAttribute('data-bridge','BRIDGE-01');
    // Hash navigation hands focus to main on the next animation frame.
    await expect(page.getByRole('main')).toBeFocused();
    const target=box.locator('[data-row="2"][data-col="2"]');
    await target.press('Enter');
    await expect(target).toHaveAttribute('aria-selected','true');
    await box.getByRole('button',{name:'落子并核对'}).click();
    await expect(box.locator('[data-met=true]')).toBeVisible();
    await page.locator('.bridge select').selectOption('9');
    await expect(box.locator('.bridge-readout')).toHaveCount(0);
    await box.locator('[data-row="1"][data-col="2"]').click();
    await box.getByRole('button',{name:'落子并核对'}).click();
    await box.getByRole('button',{name:'选中应手 B3'}).click();
    await box.getByRole('button',{name:'落子试下'}).click();
    await expect(box.locator('.bridge-readout')).toContainText('共 3 子');
    await box.getByRole('button',{name:'撤回一手'}).click();
    await expect(box.locator('[data-stone=B]')).toHaveCount(3);
    await box.getByRole('button',{name:'看达标示范'}).click();
    await expect(box.locator('.bridge-demo')).toContainText('保留足够的出口');
    await box.getByRole('button',{name:'回到我的试下'}).click();
    await expect(box.locator('[data-met=false]')).toBeVisible();
    await noOverflow();
    await page.locator('.bridge select').selectOption('13');
    expect(await box.locator('.board-viewport').evaluate(v=>v.scrollWidth<=v.clientWidth)).toBe(true);
    await box.getByRole('button',{name:'看另一种下法'}).click();
    await box.getByRole('button',{name:'下一步'}).click();
    await expect(box.locator('.bridge-readout')).toContainText('共 9 子');
    await noOverflow();
    for(let n=7;n<=12;n++){
      await page.goto('/#/route/STAGE-'+String(n).padStart(2,'0'));
      const lesson=page.locator('[data-lesson-number="'+n+'"]');
      await lesson.locator('.adv-lesson-nav').getByRole('button',{name:/Lesson Summary/}).click();
      const lab=lesson.locator('.adv-contrast');
      await lab.getByRole('button',{name:'直达对照点'}).click();
      expect(await lab.locator('.board-viewport').evaluate(v=>v.scrollWidth<=v.clientWidth)).toBe(true);
      const before=await lab.locator('.adv-contrast-readout').innerText();
      await lab.getByRole('group',{name:'切换对照条件'}).getByRole('button').last().click();
      await expect(lab.locator('.adv-contrast-readout')).not.toHaveText(before);
      await expect(lab.getByRole('button',{name:'回到起点'})).toBeVisible();
      await noOverflow();
    }
    const nav=page.locator('.adv-lesson-nav');
    await nav.getByRole('button',{name:/Try It Yourself/}).click();
    await page.locator('[data-scene-nav="ADV-12-01"]').click();
    await page.getByRole('button',{name:'提示 1：观察什么'}).click();
    await expect(page.locator('.adv-hints')).toContainText('真实棋盘的四个角');
    await page.locator('.adv-exercise [data-row="3"][data-col="3"]').click();
    await page.getByRole('button',{name:'验证本题'}).click();
    await expect(page.locator('.adv-teachback')).toContainText('别的角');
    await page.locator('.adv-teachback summary').click();
    await expect(page.locator('.adv-teachback details p')).toBeVisible();
    await noOverflow();
    expect(errors).toEqual([]);
  });
}
