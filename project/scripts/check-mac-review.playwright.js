async (page) => {
  // Run in a fresh temporary Playwright profile against the Mac build only.
  const base = 'http://127.0.0.1:4280';
  if (new URL(page.url()).origin !== base) throw Error('请先打开 Mac 本机版。');
  const button = (name) => page.getByRole('button', { name, exact: true });
  const reply = (port) => page.waitForResponse(
    r => r.url().startsWith('http://127.0.0.1:' + port + '/') && r.request().method() === 'POST',
    { timeout: 60000 }
  );
  await page.goto(base + '/#/learn/games/1');
  await button('第 9 手').click();
  await button('存入本机棋谱库并复盘').click();
  await page.getByRole('link', { name: /把当前局面做成训练卡/ }).click();
  const question = '先提掉 C2，哪几块同时多一气？';
  await page.getByRole('textbox').first().fill(question);
  await page.getByRole('gridcell', { name: /^C1，/ }).click();
  await button('对照原谱').click();
  await button('进阶 · 取舍').click();
  await button('对手实战回应').click();
  await button('深入 · 变化').click();
  const std = reply(4281);
  await button('请 KataGo 分析此局面').click();
  const response = await std;
  if (!response.ok() || response.request().postData().includes(question)) throw Error('分析或请求内容不符合要求');
  const analysis = await response.json();
  await button('在棋盘上看候选变化').click();
  if (await button('下一步').isEnabled()) await button('下一步').click();
  const lesson = '比较两条路线，再看白棋回应。';
  await page.getByRole('textbox').last().fill(lesson);
  await button('保存心得到训练卡').click();
  await page.getByText('训练卡已更新。').waitFor();
  await page.reload();
  await button('重放上次试下 · 1 手').click();
  await button('对照原谱').click();
  if (await page.getByRole('textbox').last().inputValue() !== lesson) throw Error('未能保存复盘心得');
  await page.goto(base + '/#/play/ai');
  await page.getByRole('combobox', { name: '难度' }).selectOption({ label: '极致' });
  await page.getByRole('radio', { name: /白方/ }).check();
  const strong = reply(4282);
  await button('验证设置并开始 AI 对局').click();
  const answer = await strong;
  const ai = await answer.json();
  if (!answer.ok() || ai.move.type !== 'place') throw Error('强模型未能完成落子');
  await page.getByText('轮到你（白方）', { exact: true }).first().waitFor();
  return { analysis: analysis.engine.model, visits: analysis.visits, extreme: ai.engine.model, ai: ai.move, notes: true };
}
