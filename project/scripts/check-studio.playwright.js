async (page) => {
  const widths = [360, 768, 1280],
    results = [];
  const base = page.url().split('/#')[0];
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const go = async (hash) => {
    await page.goto(base + '/#/' + hash);
    await page.waitForURL('**/#/' + hash);
  };
  const answers =
    'C C A D C tie tie C C A A tie tie A tie tie B tie tie B B A B B A B A B B A A A A A B B B B B A B B B A A tie A tie A B 1 0.5 -0.5 -1.5 1 -2 0.5 -2.5 3 -2.5'.split(
      ' ',
    );
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  async function inspect(route, width, capture = false) {
    await page.locator('main h1').first().waitFor();
    const m = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth - innerWidth;
      const board = [
        ...document.querySelectorAll('.study-board .board-viewport,.stage-board .board-viewport'),
      ];
      const cut = board.map((v) => v.scrollWidth - v.clientWidth);
      const rows = [...document.querySelectorAll('.study-board .row-labels > *')];
      const delta = rows.map((r, i) => {
        const p = document.querySelector('.study-board [data-col="0"][data-row="' + i + '"]');
        if (!p) return 0;
        const mid = (node) => {
          const r = node.getBoundingClientRect();
          return r.top + r.height / 2;
        };
        return Math.abs(mid(p) - mid(r));
      });
      return { overflow, cut: Math.max(0, ...cut), rows: rows.length, delta: Math.max(0, ...delta) };
    });
    if (m.overflow > 1 || m.cut > 1 || m.delta > 1.5) throw Error(JSON.stringify({ route, width, ...m }));
    results.push({ route, width, ...m });
    if (capture) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: 'output/playwright/curriculum/' + route + '-' + width + '.png' });
    }
  }
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 360 ? 816 : 930 });
    await go('route');
    await page.locator('.stage-board').first().waitFor();
    await inspect('route', width, true);
    await go('learn/endgame');
    await page.locator('.study-tools select').selectOption('0');
    await page.locator('.study-tools .study-row button').first().click();
    await btn('给一点提示').click();
    await page.locator('.study-choices button').first().click();
    await page
      .getByText(/再比较一次/)
      .first()
      .waitFor();
    await btn('重新预测').click();
    await page.locator('.study-choices button').nth(2).click();
    await btn('上一步').click();
    await btn('下一步').click();
    await inspect('ending', width, true);
    await go('learn/games/13');
    await btn('第 127 手').click();
    await inspect('game', width, true);
    await page.locator('.study-board [data-row="8"][data-col="9"]').click();
    await btn('查看原谱与思路').click();
    await page
      .getByText(/和原谱相同/)
      .first()
      .waitFor();
    await btn('把这手摆到原图').click();
    await page.reload();
    await page.getByText(/原谱第 127 手后/).waitFor();
    await btn('放大棋盘').click();
    await btn('恢复大小').click();
    await go('learn/club');
    await page.getByLabel('选择社团专题').selectOption('9');
    await btn('主持人手卡').click();
    await page.getByText('主持人观察').waitFor();
    if (await btn('选入备课').count()) await btn('选入备课').click();
    await inspect('club', width, true);
    await go('learn/notebook');
    await page.getByText('选择原局').first().waitFor();
    await inspect('notebook', width);
    await go('challenges?review=mistakes');
    await page
      .getByRole('heading', { name: /错题本/ })
      .first()
      .waitFor();
    await inspect('mistakes', width);
  }
  await go('learn/endgame');
  await page.locator('.study-tools select').selectOption('0');
  await page.locator('.study-tools .study-row button').first().click();
  let lines = 0;
  for (const [i, a] of answers.entries()) {
    const id = 'YOS-' + String(i + 1).padStart(3, '0');
    await page
      .getByText(new RegExp('^' + id))
      .first()
      .waitFor();
    if (i < 50) {
      const row = page.locator('.study-choices button');
      await (a === 'tie' ? row.last() : row.nth('ABCD'.indexOf(a))).click();
    } else {
      await page.getByRole('spinbutton').fill(a);
      await btn('核对').click();
    }
    await page
      .getByText(/判断正确/)
      .first()
      .waitFor({ timeout: 2000 });
    const scores = page.locator('.study-scores > div');
    for (let j = 0; j < (await scores.count()); j++) {
      if (i < 50) await page.locator('.study-choices button').nth(j).click();
      if (!(await scores.nth(j).getAttribute('class')).includes('is-active'))
        throw Error(id + ' score mismatch');
      lines++;
    }
    if (i < 59) await btn('下一题 →').click();
  }
  await page.reload();
  await page.getByText('已练 60 / 60').waitFor();
  results.push({ solved: answers.length, lines });
  if (errors.length) throw Error(errors.join(','));
  return results;
}
