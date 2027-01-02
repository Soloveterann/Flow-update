import {existsSync} from 'node:fs';
import {test, expect} from '@playwright/test';
test.beforeEach(async ({page}) => {
  await page.goto('./');
  const skip = page.getByRole('button', {name: /Skip setup/i});
  await skip.click();
});
test('training, analytics and cloud preferences', async ({page}) => {
  const button = (name: string | RegExp) => page.getByRole('button', {name, exact: true}).last();
  await button('Analytics').click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet).toContainText('Current progress');
  await button(/Back Left/).click();
  await expect(sheet).toContainText('Back Left');
  await button('Close drill').click();
  await button(/Personal plan/).click();
  await button(/Daily Challenge/).click();
  await button('Start timer').click();
  await button('Stop timer').click();
  await button('Solved').click();
  await button('Pause & save').click();
  await button('Practice').click();
  await button('Challenges').click();
  await button(/Resume Daily Challenge/).click();
  await expect(sheet).toContainText('2 / 10');
  await button('Pause & save').click();
  await button('Focus').click();
  await button('Exit focus').click();
  await button('Pause').click();
  await button('Resume').click();
  await button('Session').click();
  await button('Mastery targets').click();
  await page.getByLabel('Consecutive solves').fill('4');
  await button('Save preferences').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.f2lTrainerState).training.count)).toBe(4);
  await button('Settings').click();
  await button('Cloud backup').click();
  await expect(sheet).toContainText('Download local data');
});
test('save a collection, annotate an algorithm, run the four-pair simulator', async ({page}) => {
  const button = (name: string | RegExp) => page.getByRole('button', {name, exact: true}).last();
  await button('Cases').click();
  await button('Select').click();
  await page.locator('.lib-open').first().click();
  await button('Add selection to collection').click();
  await page.getByPlaceholder('Collection name').fill('Weekend');
  await button('Save collection').click();
  await button('Drill').click();
  await expect(page.locator('dialog[open]')).toContainText('Weekend');
  await button('Close drill').click();
  await button('Cancel').click();
  await page.locator('.lib-open').first().click();
  await page.getByText(/Study & notes/).click();
  await page.getByLabel('Personal slot notes').fill('Keep my grip');
  await expect
    .poll(() => page.evaluate(() => Object.values(JSON.parse(localStorage.f2lTrainerState).notes)))
    .toContain('Keep my grip');
  await button('Practice').click();
  await button('Challenges').click();
  await button(/Full F2L/).click();
  for (let i = 0; i < 4; i++) {
    await button('Start timer').click();
    await button('Stop timer').click();
    await button('Solved').click();
  }
  await expect(page.locator('dialog[open]')).toContainText('4/4 unassisted');
});

test('resume the same case drill without replaying its recorded grades', async ({page}) => {
  await page.getByRole('button', {name: 'Cases', exact: true}).last().click();
  await page.locator('.lib-open').first().click();
  const open = page.getByRole('button', {name: /Drill this case/});
  await open.click();
  const sheet = page.getByRole('dialog');
  const button = (name: string | RegExp) => sheet.getByRole('button', {name, exact: true});
  await sheet.getByRole('switch', {name: 'Timer'}).click();
  await button('5').click();
  await button('Start Drill').click();
  await button('Good').click();
  await button('Close drill').click();
  await open.click();
  await button(/Resume drill · 1 completed/).click();
  for (let i = 0; i < 4; i++) await button('Easy').click();
  await expect(sheet).toContainText('Drill complete');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.f2lTrainerState).history.length)).toBe(5);
});

test('recognition, blind, rotationless, weakest and survival rounds record results', async ({page}) => {
  await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
  const sheet = page.getByRole('dialog');
  const button = (name: string | RegExp) => sheet.getByRole('button', {name, exact: true});
  for (const mode of ['Recognition Sprint', 'Blind Execution', 'Rotationless Challenge', 'Weakest First', 'Survival']) {
    await page.getByRole('button', {name: 'Challenges'}).click();
    await button(new RegExp(mode)).click();
    if (mode === 'Recognition Sprint') {
      await button(/Show case/).click();
      await sheet.locator('.flow-grid button').first().click();
      await button('Next').click();
    } else {
      for (let i = 0; i < (mode === 'Survival' ? 3 : 1); i++) {
        await button('Start timer').click();
        if (mode === 'Blind Execution') await expect(sheet).toContainText('Execute from memory');
        await button('Stop timer').click();
        await button('Missed').click();
      }
    }
    if (mode !== 'Survival') await button('Finish session').click();
    await button('Done').click();
  }
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.f2lTrainerState).challenges.length)).toBe(5);
});

test('heat maps distinguish weak and unseen slots and drill the filtered history', async ({page}) => {
  const open = () => page.getByRole('button', {name: 'Analytics', exact: true}).click();
  const map = page.getByRole('region', {name: 'Heat map'});
  const weak = map.getByRole('button', {name: /Drill weakest slots/});
  await open();
  await expect(weak).toBeDisabled();
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.f2lTrainerState);
    state.history = [
      {
        case: 1,
        slot: 'Front Right',
        result: 'incorrect',
        at: new Date().toISOString(),
        durationMs: 8500,
        revealed: false,
      },
    ];
    localStorage.f2lTrainerState = JSON.stringify(state);
  });
  await page.reload();
  await open();
  await expect(map.getByRole('button', {name: /Front Right/})).toContainText('Needs practice');
  await map.getByRole('button', {name: 'Cases'}).click();
  const hasDeck = existsSync('public/assets/aistudio/f2l-case-scrambles_32dbcfff.json');
  await expect(map.locator('.hm-row button')).toHaveCount(hasDeck ? 380 : 164);
  const search = map.getByRole('searchbox');
  await search.fill('F2L-40');
  await expect(weak).toBeDisabled();
  await search.clear();
  await expect(weak).toBeEnabled();
  await map.getByLabel('Heatmap metric').selectOption('Execution');
  await expect(weak).toBeDisabled();
  await map.getByLabel('Heatmap metric').selectOption('Accuracy');
  await page.getByLabel('Library', {exact: true}).selectOption('advanced');
  await expect(map.locator('.hm-row button')).toHaveCount(hasDeck ? 216 : 0);
  await expect(weak).toBeDisabled();
  await page.getByLabel('Library', {exact: true}).selectOption('core');
  await map.getByRole('button', {name: 'Activity'}).click();
  await page.getByLabel('Period', {exact: true}).selectOption('7');
  await expect(map.locator('.hm-days button')).toHaveCount(7);
  await map.getByRole('button', {name: /1 attempt$/}).click();
  await expect(map.getByRole('status')).toContainText('1 attempt');
  await map.getByRole('button', {name: 'Slots'}).click();
  await weak.click();
  await expect(page.getByRole('dialog')).toContainText('Weakest slots');
  await expect(page.locator('.qd-list')).toContainText('Front Right');
});

test('practice actions stay separate from stats at compact and wide widths', async ({page}) => {
  await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
  const toolbar = page.locator('.flow-toolbar');
  await expect(toolbar.getByRole('button')).toHaveCount(4);
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({width, height: 844});
    const layout = await toolbar.evaluate((el) => {
      const actions = Array.from(el.querySelectorAll('button'), (button) => button.getBoundingClientRect());
      const stats = el.querySelector('.flow-stats')!.getBoundingClientRect();
      return actions.every((r, i) => r.width >= 44 && r.height >= 40 && r.bottom <= stats.top &&
        (i === 0 || r.left >= actions[i - 1].right - 1));
    });
    expect(layout, 'Trainer toolbar at ' + width).toBe(true);
  }
});
