import {expect, test, type Page} from '@playwright/test';

const STATE_KEY = 'f2lTrainerState';

async function boot(page: Page, errors: string[]) {
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  await expect(page.locator('#root[data-f2l-runtime-mounted="true"]')).toBeAttached({timeout: 20_000});

  const skipBtn = page.getByRole('button', {name: /Skip setup/i});
  if (await skipBtn.isVisible().catch(() => false)) {
    await skipBtn.click();
  }
}

async function openCases(page: Page) {
  await page.getByRole('button', {name: 'Cases', exact: true}).last().click();
  await expect(page.getByRole('heading', {name: 'F2L Cases'})).toBeVisible();
}

async function openFirstCase(page: Page) {
  await openCases(page);
  await page.getByText('F2L-1', {exact: true}).first().click();
  await expect(page.locator('.cd-screen')).toBeVisible();
}

test.describe('F2L Flow current app', () => {
  let errors: string[];

  test.beforeEach(async () => {
    errors = [];
  });

  test.afterEach(() => expect(errors, 'uncaught page errors').toEqual([]));

  test('Home exposes the current primary navigation, not removed destinations', async ({page}) => {
    await boot(page, errors);

    await expect(page.getByRole('heading', {name: 'Quick status'})).toBeVisible();
    const mobileNavigation = page.locator('nav[aria-label="Mobile navigation"]');
    const navigationButtons = mobileNavigation.locator('button');
    await expect(navigationButtons).toHaveCount(3);
    await expect(navigationButtons.nth(0)).toContainText('Home');
    await expect(navigationButtons.nth(1)).toContainText('Cases');
    await expect(navigationButtons.nth(2)).toContainText('Practice');
    await expect(page.getByRole('button', {name: 'Finger Tricks', exact: true})).toHaveCount(0);
    await expect(page.getByRole('button', {name: 'Progress', exact: true})).toHaveCount(0);

    await page.getByRole('button', {name: 'Cases', exact: true}).last().click();
    await expect(page.getByRole('heading', {name: 'F2L Cases'})).toBeVisible();
  });

  test('Cases opens a detail view with learning status, playback modes, and case navigation', async ({page}) => {
    await boot(page, errors);
    await openFirstCase(page);

    await expect(page.getByRole('heading', {name: 'F2L-1', level: 1})).toBeVisible();
    await expect(page.locator('.cd-alg').first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Previous case'})).toBeDisabled();

    const status = page.getByRole('radiogroup', {name: 'Learning status'});
    await status.getByRole('radio', {name: 'Learning'}).click();
    await expect(status.getByRole('radio', {name: 'Learning'})).toHaveAttribute('aria-checked', 'true');
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), STATE_KEY);
    expect(saved?.learnStatus?.['1']).toBe('Learning');

    const sequenceMode = page.getByRole('radiogroup', {name: 'Sequence to play'});
    await expect(sequenceMode.getByRole('radio', {name: 'Solve'})).toHaveAttribute('aria-checked', 'true');
    await sequenceMode.getByRole('radio', {name: 'Setup'}).click();
    await expect(sequenceMode.getByRole('radio', {name: 'Setup'})).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('button', {name: 'Next case'}).click();
    await expect(page.getByRole('heading', {name: 'F2L-2', level: 1})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Previous case'})).toBeEnabled();

    await page.getByRole('button', {name: 'Back to case library'}).click();
    const notationGuide = page.getByRole('tab', {name: 'Notation Guide'});
    await notationGuide.click();
    await expect(notationGuide).toHaveAttribute('aria-selected', 'true');
  });

  test('Case detail validates and adds a custom algorithm', async ({page}) => {
    await boot(page, errors);
    await openFirstCase(page);

    await page.getByRole('button', {name: 'Add custom algorithm'}).click();
    const input = page.getByRole('textbox', {name: 'Custom algorithm', exact: true});
    await input.fill('Q W E');
    await page.getByRole('button', {name: 'Add', exact: true}).click();
    await expect(page.locator('.cd-error')).toContainText("Use moves like R U R' U2 r M x.");

    await input.fill("y U' L' U L");
    await page.getByRole('button', {name: 'Add', exact: true}).click();
    await expect(page.locator('.cd-alg')).toHaveCount(3);
    await expect(page.getByRole('button', {name: 'Delete custom algorithm'})).toBeVisible();
  });

  test('Settings provides local backup and current About information', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Settings'}).click();

    await expect(page.getByRole('heading', {name: 'Settings', level: 1})).toBeVisible();
    await expect(page.getByRole('heading', {name: 'Backup & Restore'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Export Backup (.json)'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Restore from File'})).toBeVisible();
    await expect(page.getByRole('heading', {name: 'About F2L Flow'})).toBeVisible();
    await expect(page.getByText(/v2\.0\.0/).first()).toBeVisible();
    await expect(page.getByText(/algorithm alternatives and comparison/i)).toHaveCount(0);
    await expect(page.getByText(/Coaching Hub|Coaching Insights|Pair planning|Hidden-Piece Deduction|Algorithm recall|solve consistency|Ao5|Ao12|daily rep goal|progress card/i)).toHaveCount(0);
  });

  test('Practice loads rotationless scrambles, opens Options cleanly, toggles Timer, and advances cases', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();

    const active = page.locator('.pr-active-screen');
    await expect(active).toBeVisible();

    const scrambleGrid = active.locator('.font-mono .grid').first();
    await expect(scrambleGrid).toBeVisible();
    const initialTokens = (await scrambleGrid.locator('span').allTextContents()).map(t => t.trim()).filter(Boolean);
    expect(initialTokens.length).toBeGreaterThanOrEqual(4);
    for (const token of initialTokens) {
      expect(token).not.toMatch(/^[xyz]/i);
    }

    // Timer defaults to On
    await expect(page.getByRole('button', {name: /Hold to arm timer/i})).toBeVisible();

    // Options popover floats cleanly without being trapped in flow
    await page.getByRole('button', {name: 'Practice options and filters'}).click();
    const menu = page.getByRole('menu', {name: 'Practice options'});
    await expect(menu).toBeVisible();
    const position = await menu.evaluate(el => window.getComputedStyle(el).position);
    expect(position).toBe('absolute');

    const timerGroup = menu.getByRole('radiogroup', {name: 'Timer mode'});
    await expect(timerGroup.getByRole('radio', {name: 'Timer'})).toHaveAttribute('aria-checked', 'true');
    await timerGroup.getByRole('radio', {name: 'Off'}).click();
    await expect(timerGroup.getByRole('radio', {name: 'Off'})).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('button', {name: /Hold to arm timer/i})).toHaveCount(0);

    await timerGroup.getByRole('radio', {name: 'Timer'}).click();
    await expect(timerGroup.getByRole('radio', {name: 'Timer'})).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole('button', {name: /Hold to arm timer/i})).toBeVisible();

    // Advance to the next case and confirm the scramble updates
    const initialScramble = initialTokens.join(' ');
    await page.getByRole('button', {name: 'Next case'}).click();
    await expect.poll(async () => {
      const nextTokens = (await scrambleGrid.locator('span').allTextContents()).map(t => t.trim()).filter(Boolean);
      return nextTokens.join(' ');
    }).not.toBe(initialScramble);
  });
});
