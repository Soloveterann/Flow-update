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

    // Options popover floats cleanly without being trapped in flow and is labeled with active mode
    await page.getByRole('button', {name: 'Trainer Options'}).click();
    const menu = page.getByRole('menu', {name: 'Trainer Options'});
    await expect(menu).toBeVisible();
    await expect(menu.getByText('Trainer Options', {exact: true})).toBeVisible();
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

  test('Practice timer updates Last/Best/Avg on stop, Hint keeps a clean label, and Drill repeats the same case', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();

    const active = page.locator('.pr-active-screen');

    // Start and stop timer via Space -> Last, Best, Avg update immediately from '—'
    await page.keyboard.down('Space');
    await page.waitForTimeout(380);
    await page.keyboard.up('Space');
    await page.waitForTimeout(180);
    await page.keyboard.press('Space');

    const lastBtn = active.getByRole('button', {name: /^Last\s+/});
    const bestBtn = active.getByRole('button', {name: /^Best\s+/});
    const avgBtn = active.getByRole('button', {name: /^Avg\s+/});
    await expect(lastBtn).not.toContainText('—');
    await expect(bestBtn).not.toContainText('—');
    await expect(avgBtn).not.toContainText('—');

    // Grading afterward updates the existing solve instead of duplicating it
    await active.getByRole('button', {name: 'Got It'}).click();
    await expect(active.getByText(/1 done/)).toBeVisible();

    const hintBtn = active.getByRole('button', {name: /hint/i});
    const showBtn = active.getByRole('button', {name: 'Show Solution'});
    await expect(showBtn).toBeVisible();

    // First click reveals 1 move in strip while keeping button label strictly 'Hint'
    await hintBtn.click();
    await expect(hintBtn).toHaveText('Hint');
    await expect(active.getByText(/^1 \/ \d+$/)).toBeVisible();

    // Keep clicking until Show Solution flips to Hide Solution
    for (let i = 0; i < 20; i += 1) {
      if (await active.getByRole('button', {name: 'Hide Solution'}).isVisible().catch(() => false)) {
        break;
      }
      await hintBtn.click();
    }

    await expect(active.getByRole('button', {name: 'Hide Solution'})).toBeVisible();
    await expect(hintBtn).toBeDisabled();

    // Hiding resets progress so user can re-quiz from move 1
    await active.getByRole('button', {name: 'Hide Solution'}).click();
    await expect(active.getByRole('button', {name: 'Show Solution'})).toBeVisible();
    await expect(hintBtn).toBeEnabled();
    await expect(hintBtn).toHaveText('Hint');

    // Old nested Drill switch inside Trainer is gone; Drill is its own top-level tab
    await expect(active.getByRole('switch', {name: 'Drill'})).toHaveCount(0);
    const modeTabs = page.getByRole('tablist', {name: 'Practice tool mode'});
    await expect(modeTabs.getByRole('tab', {name: 'Trainer'}).locator('svg')).toBeVisible();
    await expect(modeTabs.getByRole('tab', {name: 'Drill'}).locator('svg')).toBeVisible();
    await expect(modeTabs.getByRole('tab', {name: /Metronome/}).locator('svg')).toBeVisible();

    await modeTabs.getByRole('tab', {name: 'Drill'}).click();
    await expect(modeTabs.getByRole('tab', {name: 'Drill'})).toHaveAttribute('aria-selected', 'true');

    const drillPanel = page.getByLabel('Muscle-memory drill controls');
    await expect(drillPanel).toBeVisible();
    await expect(drillPanel.getByText(/^Rep 1 of \d+$/)).toBeVisible();
    await expect(drillPanel.getByText(/^\d+ cycle$/)).toBeVisible();
    await expect(drillPanel.getByRole('progressbar', {name: 'Drill set progress'})).toBeVisible();

    // Top card always shows Setup moves (Case state only; no Solved/Case switch)
    await expect(active.getByText('Setup moves', {exact: true})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Copy setup'})).toBeVisible();
    await expect(drillPanel.getByRole('radiogroup', {name: 'Drill starting state'})).toHaveCount(0);

    // Inline favorite-aware algorithm selector sits inside the Drill panel
    await expect(drillPanel.getByRole('button', {name: /^Drill algorithm:/})).toBeVisible();

    // Dedicated Drill Options popover contains Loop sets and Move tick (no Timer or Blind recall)
    await page.getByRole('button', {name: 'Drill Options'}).click();
    const drillMenu = page.getByRole('menu', {name: 'Drill Options'});
    await expect(drillMenu).toBeVisible();
    await expect(drillMenu.getByText('Drill Options', {exact: true})).toBeVisible();
    await expect(drillMenu.getByRole('switch', {name: 'Loop sets'})).toHaveAttribute('aria-checked', 'false');
    await expect(drillMenu.getByRole('switch', {name: 'Move tick'})).toHaveAttribute('aria-checked', 'false');
    await expect(drillMenu.getByRole('radiogroup', {name: 'Timer mode'})).toHaveCount(0);
    await expect(drillMenu.getByRole('switch', {name: 'Blind recall'})).toHaveCount(0);
    await drillMenu.getByRole('switch', {name: 'Loop sets'}).click();
    await expect(drillMenu.getByRole('switch', {name: 'Loop sets'})).toHaveAttribute('aria-checked', 'true');
    await drillMenu.getByRole('switch', {name: 'Loop sets'}).click();
    await page.keyboard.press('Escape');
    await expect(drillMenu).toHaveCount(0);

    const repsGroup = drillPanel.getByRole('group', {name: 'Drill reps'});
    const autoBtn = repsGroup.getByRole('button', {name: /^Auto \(\d+\)$/});
    const autoText = (await autoBtn.textContent()) ?? '';
    const cycleMatch = autoText.match(/\((\d+)\)/);
    const cycle = cycleMatch ? Number(cycleMatch[1]) : 1;
    await expect(autoBtn).toHaveAttribute('aria-pressed', 'true');

    // Typing a non-multiple rounds UP to the next full cycle multiple
    const nonMultiple = cycle + 1;
    const expectedRounded = cycle * 2;
    const customInput = repsGroup.getByRole('textbox', {name: 'Custom reps'});
    await customInput.fill(String(nonMultiple));
    await customInput.press('Enter');
    await expect(drillPanel.getByText(`Rep 1 of ${expectedRounded}`)).toBeVisible();
    await expect(drillPanel.getByText(`Rounded ${nonMultiple} → ${expectedRounded}`)).toBeVisible();

    // Switching back to Auto restores 1× cycle
    await autoBtn.click();
    await expect(autoBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(drillPanel.getByText(`Rep 1 of ${cycle}`)).toBeVisible();

    const speedSlider = drillPanel.getByRole('slider', {name: 'Drill speed in moves per second'});
    await speedSlider.fill('2.5');
    await expect(drillPanel.getByText('2.5 MPS')).toBeVisible();
    await expect(drillPanel.getByText('Half turns play slightly slower.')).toBeVisible();

    // Switching into Drill must NOT auto-play
    await expect(drillPanel.getByRole('button', {name: 'Play'})).toBeVisible();

    await drillPanel.getByRole('button', {name: 'Play'}).click();
    await expect(drillPanel.getByText(/Starting in \d…/)).toBeVisible();
    await expect(drillPanel.getByRole('button', {name: 'Pause'})).toBeVisible({timeout: 6_000});
    await expect(drillPanel.locator('[aria-current="step"]')).toBeVisible({timeout: 5_000});

    await drillPanel.getByRole('button', {name: 'Pause'}).click();
    await expect(drillPanel.getByRole('button', {name: 'Play'})).toBeVisible();

    await drillPanel.getByRole('button', {name: 'Restart drill set'}).click();
    await expect(drillPanel.getByText(`Rep 1 of ${cycle}`)).toBeVisible();

    // Clicking Case from Drill opens Case Detail with Back to Drill, returning to exact mode & case
    const drillCaseBadge = (await active.locator('span.t-btn-accent-soft').first().textContent())?.trim() || '';
    await page.getByRole('button', {name: /Open .* walkthrough/i}).click();
    await expect(page.locator('.cd-screen')).toBeVisible();
    await page.getByRole('button', {name: 'Back to Drill'}).click();
    await expect(modeTabs.getByRole('tab', {name: 'Drill'})).toHaveAttribute('aria-selected', 'true');
    await expect(active.locator('span.t-btn-accent-soft').first()).toHaveText(drillCaseBadge);
    await expect(drillPanel.getByRole('button', {name: 'Play'})).toBeVisible();

    // Leaving Practice for Home and returning preserves Drill mode (never resets to Trainer)
    await page.getByRole('button', {name: 'Home', exact: true}).last().click();
    await expect(page.getByRole('heading', {name: 'Quick status'})).toBeVisible();
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    await expect(modeTabs.getByRole('tab', {name: 'Drill'})).toHaveAttribute('aria-selected', 'true');
    await expect(drillPanel.getByRole('button', {name: 'Play'})).toBeVisible();

    // Returning to Trainer tab cleanly restores quiz controls
    await modeTabs.getByRole('tab', {name: 'Trainer'}).click();
    await expect(active.getByRole('button', {name: 'Show Solution'})).toBeVisible();
  });

  test('Practice Lookahead Trainer defaults to Cube Net, shows tab icons, and uses dedicated Options', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();

    const active = page.locator('.pr-active-screen');
    const modeTabs = page.getByRole('tablist', {name: 'Practice tool mode'});
    await expect(modeTabs).toBeVisible();
    // All three mode tabs display icons
    await expect(modeTabs.getByRole('tab', {name: 'Trainer'}).locator('svg')).toBeVisible();
    await expect(modeTabs.getByRole('tab', {name: 'Drill'}).locator('svg')).toBeVisible();
    await expect(modeTabs.getByRole('tab', {name: /Metronome/}).locator('svg')).toBeVisible();
    await modeTabs.getByRole('tab', {name: /Metronome/}).click();

    // Header shows Lookahead Trainer (no F2L-X or FR badge), Case disappears, compact New appears
    await expect(active.getByText('Lookahead Trainer', {exact: true})).toBeVisible();
    await expect(active.getByText('Full Scramble', {exact: true})).toHaveCount(0);
    await expect(active.getByText(/^F2L-\d+$/)).toHaveCount(0);
    await expect(active.getByText(/^(FR|FL|BR|BL)$/)).toHaveCount(0);
    await expect(page.getByRole('button', {name: /Open .* walkthrough/i})).toHaveCount(0);

    // Defaults directly to 2D Cube Net preview
    await expect(active.getByRole('img', {name: /2D unfolded cube net/i})).toBeVisible();

    const newBtn = page.getByRole('button', {name: 'Generate new scramble'});
    await expect(newBtn).toHaveText('New');

    const scrambleGrid = active.locator('.font-mono .grid').first();
    const initialMoves = (await scrambleGrid.locator('span').allTextContents()).map(t => t.trim()).filter(Boolean);
    expect(initialMoves).toHaveLength(20);

    await newBtn.click();
    await expect.poll(async () => {
      const nextMoves = (await scrambleGrid.locator('span').allTextContents()).map(t => t.trim()).filter(Boolean);
      return nextMoves.join(' ');
    }).not.toBe(initialMoves.join(' '));

    const panel = page.getByLabel('Lookahead metronome controls');
    await expect(panel).toBeVisible();
    await expect(panel.getByText('1.5 TPS')).toBeVisible();
    // Pause-free presets & footer haptic switch are removed
    await expect(panel.getByRole('group', {name: 'BPM presets'})).toHaveCount(0);
    await expect(panel.getByRole('switch', {name: /Haptic/i})).toHaveCount(0);

    // Dedicated Metronome Options popover (Cube Net default, Scramble length, Haptic pulse)
    await page.getByRole('button', {name: 'Metronome Options'}).click();
    const menu = page.getByRole('menu', {name: 'Metronome Options'});
    await expect(menu).toBeVisible();
    await expect(menu.getByText('Metronome Options', {exact: true})).toBeVisible();
    await expect(menu.getByRole('radio', {name: 'Cube Net'})).toHaveAttribute('aria-checked', 'true');

    await menu.getByRole('radio', {name: '25'}).click();
    await expect.poll(async () => {
      const moves = (await scrambleGrid.locator('span').allTextContents()).map(t => t.trim()).filter(Boolean);
      return moves.length;
    }).toBe(25);

    const hapticSwitch = menu.getByRole('switch', {name: 'Haptic pulse'});
    await hapticSwitch.click();
    await expect(hapticSwitch).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // Type a BPM above 240 directly
    const bpmInput = panel.getByRole('textbox', {name: 'BPM'});
    await bpmInput.fill('360');
    await bpmInput.press('Enter');
    await expect(bpmInput).toHaveValue('360');
    await expect(panel.getByText('6.0 TPS')).toBeVisible();

    // Switch tick voice to Silent for visual-only check
    const voiceGroup = panel.getByRole('radiogroup', {name: 'Metronome tick sound'});
    await voiceGroup.getByRole('radio', {name: 'Silent'}).click();
    await expect(voiceGroup.getByRole('radio', {name: 'Silent'})).toHaveAttribute('aria-checked', 'true');
    await expect(panel.getByText('Visual pulse only')).toBeVisible();

    // Start metronome and verify it stays active while returning to Trainer mode
    await panel.getByRole('button', {name: 'Start metronome'}).click();
    await expect(panel.getByRole('button', {name: 'Stop metronome'})).toBeVisible();

    await modeTabs.getByRole('tab', {name: 'Trainer'}).click();
    await expect(modeTabs.getByRole('tab', {name: 'Metronome · 360'})).toBeVisible();
    await expect(page.getByRole('button', {name: /Open .* walkthrough/i})).toBeVisible();

    // Return and stop cleanly
    await modeTabs.getByRole('tab', {name: 'Metronome · 360'}).click();
    await panel.getByRole('button', {name: 'Stop metronome'}).click();
    await expect(panel.getByRole('button', {name: 'Start metronome'})).toBeVisible();
  });

  test('Drill End session stops the 3D cube immediately even when Loop sets is enabled', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();

    const modeTabs = page.getByRole('tablist', {name: 'Practice tool mode'});
    await modeTabs.getByRole('tab', {name: 'Drill'}).click();

    const drillPanel = page.getByLabel('Muscle-memory drill controls');
    await expect(drillPanel).toBeVisible();

    // Enable Loop sets in Drill Options and play at 10 MPS so a full cycle completes quickly
    await page.getByRole('button', {name: 'Drill Options'}).click();
    const drillMenu = page.getByRole('menu', {name: 'Drill Options'});
    await drillMenu.getByRole('switch', {name: 'Loop sets'}).click();
    await expect(drillMenu.getByRole('switch', {name: 'Loop sets'})).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    const speedSlider = drillPanel.getByRole('slider', {name: 'Drill speed in moves per second'});
    await speedSlider.fill('10');
    await expect(drillPanel.getByText('10 MPS')).toBeVisible();

    await drillPanel.getByRole('button', {name: 'Play'}).click();
    await expect(drillPanel.getByRole('button', {name: 'Pause'})).toBeVisible({timeout: 6_000});

    // Wait for at least one looped cycle to finish so End session becomes enabled while still looping
    const endBtn = drillPanel.getByRole('button', {name: 'End session'});
    await expect(endBtn).toBeEnabled({timeout: 15_000});
    await expect(drillPanel.getByRole('button', {name: 'Pause'})).toBeVisible();

    await endBtn.click();
    const summaryDialog = page.getByRole('dialog', {name: 'Drill session summary'});
    await expect(summaryDialog).toBeVisible();
    await expect(page.locator('.cs-live-move.is-visible')).toHaveCount(0);

    // Dismissing the summary leaves Drill stopped (Play shown, live step & cube stay still)
    await summaryDialog.getByRole('button', {name: /Done & Reset Session/i}).click();
    await expect(summaryDialog).toHaveCount(0);
    await expect(drillPanel.getByRole('button', {name: 'Play'})).toBeVisible();

    const repBefore = await drillPanel.getByText(/^Rep \d+ of \d+$/).textContent();
    await page.waitForTimeout(700);
    await expect(drillPanel.getByRole('button', {name: 'Play'})).toBeVisible();
    await expect(page.locator('.cs-live-move.is-visible')).toHaveCount(0);
    await expect(drillPanel.getByText(/^Rep \d+ of \d+$/)).toHaveText(repBefore ?? '');
  });

  test('Home renders futuristic 4D core dashboard, edits daily goal, and routes Quick actions', async ({page}) => {
    await boot(page, errors);

    await expect(page.getByRole('region', {name: '4D F2L Core'})).toBeVisible();
    await expect(page.locator('.home-core4d-stage')).toBeVisible();
    await expect(page.getByRole('region', {name: 'Next up recommendation'})).toBeVisible();
    await expect(page.getByRole('region', {name: "Today's activity"})).toBeVisible();
    await expect(page.getByRole('region', {name: 'Quick actions'})).toBeVisible();
    await expect(page.getByRole('region', {name: 'Drill best speeds'})).toBeVisible();
    await expect(page.getByRole('heading', {name: 'Quick status'})).toBeVisible();

    // No horizontal overflow
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);

    // Inline daily goal edit on Home Today panel persists
    await page.getByRole('button', {name: /Edit daily goal/i}).click();
    const goalInput = page.getByRole('spinbutton', {name: 'Daily rep goal'});
    await goalInput.fill('35');
    await page.getByRole('button', {name: 'Save', exact: true}).click();
    await expect(page.getByRole('button', {name: /Edit daily goal \(currently 35 reps\)/i})).toBeVisible();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), STATE_KEY);
    expect(saved?.dailyGoal).toBe(35);

    // Review due routes to Practice with Weak / Due filter (even with 0 due cases)
    await page.getByRole('button', {name: /Review due/i}).click();
    await expect(
      page.locator('.pr-active-screen').or(page.getByText('No matching cases')),
    ).toBeVisible();
  });
});

