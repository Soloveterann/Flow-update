import {existsSync} from 'node:fs';
import {expect, test, type Page} from '@playwright/test';

const hasArchive = existsSync('public/assets/aistudio/f2l-algorithms_10f4da0c.json');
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

async function openLibrary(page: Page) {
  await page.getByRole('button', {name: 'Cases', exact: true}).last().click();
  await expect(page.getByRole('button', {name: /Standard F2L/i})).toBeVisible();
  await expect(page.getByRole('button', {name: /Advanced F2L/i})).toBeVisible();
  await expect(page.locator('.lib-open:visible')).toHaveCount(41);
}

async function openCases(page: Page) {
  await openLibrary(page);
  await page.getByRole('button', {name: /Standard F2L/i}).click();
  await expect(page.getByRole('heading', {name: 'Cases', exact: true})).toBeVisible();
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

    await expect(page.getByRole('heading', {name: /Good (morning|afternoon|evening)!/})).toBeVisible();
    const mobileNavigation = page.locator('nav[aria-label="Mobile navigation"]');
    const navigationButtons = mobileNavigation.locator('button');
    await expect(navigationButtons).toHaveCount(3);
    await expect(navigationButtons.nth(0)).toContainText('Home');
    await expect(navigationButtons.nth(1)).toContainText('Cases');
    await expect(navigationButtons.nth(2)).toContainText('Practice');
    await expect(page.getByRole('button', {name: 'Finger Tricks', exact: true})).toHaveCount(0);
    await expect(page.getByRole('button', {name: 'Progress', exact: true})).toHaveCount(0);

    await openLibrary(page);
    await expect(page.getByRole('button', {name: /Notation Guide/i})).toBeVisible();
  });

  test('Cases opens a detail view with learning status, playback modes, and case navigation', async ({page}) => {
    await boot(page, errors);
    await openFirstCase(page);

    await expect(page.getByRole('heading', {name: 'F2L-1', level: 1})).toBeVisible();
    await expect(page.locator('.cd-alg').first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Previous case'})).toBeDisabled();

    const status = page.locator('[data-slot-progress]');
    await status.locator('[data-slot-pill]').first().click();
    await expect(status).toHaveAttribute('data-learn-status', 'Learning');
    await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null')?.learnStatus?.['1'], STATE_KEY)).toBe('Learning');

    const sequenceMode = page.getByRole('radiogroup', {name: 'Sequence to play'});
    await expect(sequenceMode.getByRole('radio', {name: 'Solve'})).toHaveAttribute('aria-checked', 'true');
    await sequenceMode.getByRole('radio', {name: 'Setup'}).click();
    await expect(sequenceMode.getByRole('radio', {name: 'Setup'})).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('button', {name: 'Next case'}).click();
    await expect(page.getByRole('heading', {name: 'F2L-2', level: 1})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Previous case'})).toBeEnabled();

    await page.getByRole('button', {name: 'Back to case library'}).click();
    await expect(page.getByRole('button', {name: /Standard F2L/i})).toBeVisible();
    await page.getByRole('button', {name: /Notation Guide/i}).click();
    await expect(page.getByRole('heading', {name: 'Notation Guide'})).toBeVisible();
  });

  test('Mark all learned keeps individual slots editable', async ({page}) => {
    await boot(page, errors);
    await openFirstCase(page);
    const card = page.locator('[data-slot-progress]');
    const slots = card.locator('[data-slot-pill]');
    const learned = card.locator('[data-slot-pill][aria-pressed="true"]');
    const grid = await card.getByRole('group').boundingBox();
    const frontLeft = page.getByRole('button', {name: /^Select Front Left slot/});
    const reference = await frontLeft.boundingBox();
    expect(grid).toMatchObject({x: reference!.x, width: reference!.width, height: reference!.width});
    const height = await card.evaluate(el => el.getBoundingClientRect().height);
    await slots.first().click();
    await expect(learned).toHaveCount(1);
    await card.getByRole('button', {name: 'Mark all learned'}).click();
    await expect(learned).toHaveCount(4);
    await expect(card).toHaveAttribute('data-learn-status', 'Learned');
    expect(await card.evaluate(el => el.getBoundingClientRect().height)).toBe(height);
    const undo = card.getByRole('button', {name: 'Undo'});
    await undo.click();
    await expect(learned).toHaveCount(1);
    await expect(slots.first()).toHaveAttribute('aria-pressed', 'true');
    await card.getByRole('button', {name: 'Mark all learned'}).click();
    await slots.last().click();
    await expect(undo).toBeHidden();
    await expect(learned).toHaveCount(3);
    await expect(card).toHaveAttribute('data-learn-status', 'Learning');
  });

  test('Case drill records a session and leaves learning progress manual', async ({page}) => {
    await boot(page, errors);
    await openFirstCase(page);
    const card = page.locator('[data-slot-progress]');
    await card.locator('[data-slot-pill]').first().click();
    const open = card.getByRole('button', {name: /Drill this case/});
    await open.click();
    const sheet = page.getByRole('dialog');
    const action = (name: string) => sheet.getByRole('button', {name, exact: true});
    await expect(action('Back Left')).toHaveAttribute('aria-pressed', 'false');
    await expect(action('Front Left')).toHaveAttribute('aria-pressed', 'true');
    await action('5').click();
    await sheet.getByRole('switch', {name: 'Timer'}).click();
    await action('Start Drill').click();
    await expect(sheet.getByRole('heading', {name: 'Algorithm'})).toHaveCount(0);
    await action('Reveal algorithm').click();
    await expect(sheet.getByRole('heading', {name: 'Algorithm'})).toBeVisible();
    for (const grade of ['Good', 'Again', 'Easy', 'Good', 'Good']) await action(grade).click();
    await expect(sheet.getByRole('heading', {name: /Drill complete/})).toBeVisible();
    await expect(card.locator('[aria-pressed=true]')).toHaveCount(1);
    await action('Mark practiced slots learned').click();
    await action('Done').click();
    await expect(card.locator('[aria-pressed=true]')).toHaveCount(4);
    await open.click();
    await expect(sheet.getByRole('switch', {name: 'Timer'})).not.toBeChecked();
    await expect(action('5')).toHaveAttribute('aria-pressed', 'true');
  });

  test('Case detail validates and adds a custom algorithm', async ({page}) => {
    await boot(page, errors);
    await openFirstCase(page);

    await page.getByRole('button', {name: 'Add custom algorithm'}).click();
    const input = page.getByRole('textbox', {name: 'Custom algorithm', exact: true});
    await input.fill('Q W E');
    await page.getByRole('button', {name: 'Add', exact: true}).click();
    await expect(page.locator('.cd-error')).toContainText("Use moves like R U R' U2 r M.");

    await input.fill("y U' L' U L");
    await page.getByRole('button', {name: 'Add', exact: true}).click();
    await expect(page.locator('.cd-error')).toContainText('without whole-cube rotations');
    await input.fill("U' F' U F");
    await page.getByRole('button', {name: 'Add', exact: true}).click();
    await expect(page.locator('.cd-alg')).toHaveCount(3);
    await expect(page.getByRole('button', {name: 'Delete custom algorithm'})).toBeVisible();

    const algHeaderPos = await page.locator('.cd-algs-head').evaluate(el => window.getComputedStyle(el).position);
    expect(algHeaderPos).toBe('sticky');
  });

  test('Settings provides unified Cube Appearance box (no Light/Dark), backup, and About info', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Settings'}).click();

    await expect(page.getByRole('heading', {name: 'Settings', level: 1})).toBeVisible();
    // Light/Dark color mode toggle lives in the header Theme switcher, not inside Settings
    await expect(page.locator('main').getByRole('radiogroup', {name: 'Color mode'})).toHaveCount(0);

    // Compact Cube Appearance box keeps Realistic/Flat, Peek magnets, and Reset in the same row
    const appearCard = page.locator('details.sf-appear');
    await appearCard.locator('summary').click();
    await expect(appearCard.getByRole('radiogroup', {name: 'Cube finish'})).toBeVisible();
    await expect(appearCard.getByRole('radio', {name: 'Realistic'})).toBeVisible();
    await expect(appearCard.getByRole('radio', {name: 'Flat'})).toBeVisible();
    const peekBtn = appearCard.getByRole('button', {name: /Peek magnets/i});
    const resetViewBtn = appearCard.getByRole('button', {name: 'Reset preview angle'});
    await expect(peekBtn).toBeVisible();
    await expect(resetViewBtn).toBeVisible();
    const finishBox = await appearCard.getByRole('radiogroup', {name: 'Cube finish'}).boundingBox();
    const peekBox = await peekBtn.boundingBox();
    expect(finishBox && peekBox).toBeTruthy();
    expect(Math.abs(finishBox!.y - peekBox!.y)).toBeLessThanOrEqual(8);

    const internalsTab = appearCard.getByRole('tab', {name: 'Internals'});
    const magnetsTab = appearCard.getByRole('tab', {name: 'Magnets'});
    await expect(internalsTab).toHaveAttribute('aria-selected', 'true');
    await expect(appearCard.getByText('Internals Plastic')).toBeVisible();
    await magnetsTab.click();
    await expect(magnetsTab).toHaveAttribute('aria-selected', 'true');
    await expect(appearCard.getByText('Magnet Capsules')).toBeVisible();

    // Compact 3D Cube Display & Feedback Test cue
    await expect(page.getByRole('radiogroup', {name: 'F2L piece masking'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Test cue'})).toBeVisible();

    // Changelog is collapsed by default
    const changelog = page.locator('details.sf-changelog');
    await expect(changelog).toBeVisible();
    await expect(changelog).not.toHaveAttribute('open', '');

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
    if (!existsSync('public/assets/aistudio/f2l-case-scrambles_32dbcfff.json')) {
      await expect(menu.getByRole('radio', {name: 'Advanced'})).toBeDisabled();
    }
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
    await page.clock.install();
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();

    const active = page.locator('.pr-active-screen');
    await expect(active.getByRole('button', {name: /Hold to arm timer/i})).toBeVisible();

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
    await expect(modeTabs.getByRole('tab', {name: 'Trainer'})).toBeVisible();
    await expect(modeTabs.getByRole('tab', {name: 'Drill'})).toBeVisible();
    await expect(modeTabs.getByRole('tab', {name: /Metronome/})).toBeVisible();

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

    // 3D CycleRepsWheel adjusts target reps in cycle multiples via keyboard/scroll/drag
    const repsWheel = drillPanel.getByRole('spinbutton', {name: /Target reps per set in cycle multiples/i});
    await expect(repsWheel).toBeVisible();
    const cycle = Number(await repsWheel.getAttribute('aria-valuemin')) || 1;
    await expect(repsWheel).toHaveAttribute('aria-valuenow', String(cycle));
    await expect(drillPanel.getByText(`Rep 1 of ${cycle}`)).toBeVisible();

    await repsWheel.focus();
    await repsWheel.press('ArrowUp');
    await expect(repsWheel).toHaveAttribute('aria-valuenow', String(cycle * 2));
    await expect(drillPanel.getByText(`Rep 1 of ${cycle * 2}`)).toBeVisible();

    await repsWheel.press('Home');
    await expect(repsWheel).toHaveAttribute('aria-valuenow', String(cycle));
    await expect(drillPanel.getByText(`Rep 1 of ${cycle}`)).toBeVisible();

    const speedSlider = drillPanel.getByRole('slider', {name: 'Drill speed in moves per second'});
    await speedSlider.fill('2.5');
    await expect(drillPanel.getByText('2.5 MPS')).toBeVisible();

    // Adaptive speed toggle sits inside the deck and toggles cleanly
    const pushSwitch = drillPanel.getByRole('switch', {name: 'Adaptive speed'});
    await expect(pushSwitch).toBeVisible();
    const pushInitial = await pushSwitch.getAttribute('aria-checked');
    await pushSwitch.click();
    await expect(pushSwitch).toHaveAttribute('aria-checked', pushInitial === 'true' ? 'false' : 'true');
    await pushSwitch.click();
    await expect(pushSwitch).toHaveAttribute('aria-checked', pushInitial ?? 'false');

    // Switching into Drill must NOT auto-play
    await expect(drillPanel.getByRole('button', {name: 'Play'})).toBeVisible();

    // Hold each countdown state until the browser has rendered it, even on slow CI runners.
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 5000)));
    await drillPanel.getByRole('button', {name: 'Play'}).click();
    for (const seconds of [3, 2, 1]) {
      await expect(drillPanel.getByText(`Starting in ${seconds}…`)).toBeVisible();
      await page.clock.fastForward(1000);
    }
    await page.clock.runFor(64);
    await expect(drillPanel.getByRole('button', {name: 'Pause'})).toBeVisible();
    await expect(drillPanel.locator('[aria-current="step"]')).toBeVisible({timeout: 5_000});

    await drillPanel.getByRole('button', {name: 'Pause'}).click();
    await page.clock.resume();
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
    await expect(page.getByRole('region', {name: 'Home overview'})).toBeVisible();
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    await expect(modeTabs.getByRole('tab', {name: 'Drill'})).toHaveAttribute('aria-selected', 'true');
    await expect(drillPanel.getByRole('button', {name: 'Play'})).toBeVisible();

    // Returning to Trainer tab cleanly restores quiz controls
    await modeTabs.getByRole('tab', {name: 'Trainer'}).click();
    await expect(active.getByRole('button', {name: 'Show Solution'})).toBeVisible();
  });

  test('Practice Lookahead Trainer defaults to Cube Net, exposes mode tabs, and uses dedicated Options', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();

    const active = page.locator('.pr-active-screen');
    const modeTabs = page.getByRole('tablist', {name: 'Practice tool mode'});
    await expect(modeTabs).toBeVisible();
    // The sticky mode switcher exposes all three modes as accessible text tabs
    await expect(modeTabs.getByRole('tab', {name: 'Trainer'})).toBeVisible();
    await expect(modeTabs.getByRole('tab', {name: 'Drill'})).toBeVisible();
    await expect(modeTabs.getByRole('tab', {name: /Metronome/})).toBeVisible();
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
    const metronomeTab = modeTabs.getByRole('tab', {name: /Metronome/});
    await expect(metronomeTab).toBeVisible();
    await expect(metronomeTab).toContainText('360');
    await expect(page.getByRole('button', {name: /Open .* walkthrough/i})).toBeVisible();

    // Return and stop cleanly
    await metronomeTab.click();
    await panel.getByRole('button', {name: 'Stop metronome'}).click();
    await expect(panel.getByRole('button', {name: 'Start metronome'})).toBeVisible();
  });

  test('Drill rates fixed-speed sets and builds a weak queue from mistakes', async ({page}) => {
    await page.addInitScript(() => {
      localStorage.setItem('f2l-practice-hide-cube', '1');
      localStorage.setItem('f2l-practice-deck-mode', 'drill');
    });
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    const panel = page.getByLabel('Muscle-memory drill controls');
    await panel.getByRole('switch', {name: 'Ghost mode'}).click();
    await panel.getByRole('slider', {name: 'Drill speed in moves per second'}).fill('8');
    await panel.getByRole('button', {name: 'Play', exact: true}).click();
    await panel.getByRole('button', {name: /^Clean/}).click();
    await expect(panel.getByText('On · 1/3')).toBeVisible();
    await expect(panel.getByText('•').first()).toBeVisible();
    await panel.getByRole('button', {name: 'Replay', exact: true}).click();
    await panel.getByRole('button', {name: /^Mistake/}).click();
    await expect(panel.getByText('On · 0/3')).toBeVisible();
    await panel.getByRole('button', {name: 'End session'}).click();
    const summary = page.getByRole('dialog', {name: 'Drill session summary'});
    await expect(summary.getByText('50%')).toBeVisible();
    await expect(summary.getByText('Personal best')).toBeVisible();
    await summary.getByRole('button', {name: 'Close session summary'}).click();
    await panel.getByRole('button', {name: 'Open session cases'}).click();
    await page.getByRole('button', {name: /Start weak queue/}).click();
    await expect(panel.getByRole('button', {name: 'Open session cases (1)'})).toBeVisible();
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

  test('Home shows a recommendation, per-slot progress and weekly activity', async ({page}) => {
    await boot(page, errors);

    const hero = page.getByRole('region', {name: 'Home overview'});
    await expect(hero).toBeVisible();
    await expect(hero.getByRole('heading', {name: /Good (morning|afternoon|evening)!/})).toBeVisible();
    await expect(hero.getByRole('img', {name: /Rubik's cube/})).toBeVisible();
    const nextUp = page.getByRole('region', {name: 'Next Up'});
    await expect(nextUp.getByRole('button', {name: 'Start Learning'})).toBeVisible();
    await expect(nextUp.getByRole('button', {name: 'Quick Drill'})).toBeVisible();
    const weekly = page.getByRole('region', {name: 'This week'});
    await expect(weekly.getByRole('listitem')).toHaveCount(7);
    await expect(hero.getByText('0/164 slots learned')).toBeVisible();
    await expect(hero.getByText(hasArchive ? '0/216 slots learned' : 'Unavailable · Retry')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await hero.getByRole('button', {name: /Standard F2L/}).click();
    await expect(page.getByRole('heading', {name: 'Cases', exact: true})).toBeVisible();
  });

  test('Theme switcher opens crisp and unblurred, toggles Light/Dark, and switches themes live', async ({page}) => {
    await boot(page, errors);

    await page.getByRole('button', {name: /Switch visual theme/i}).click();

    const wheel = page.getByRole('listbox', {name: /Visual themes scroll wheel/i});
    await expect(wheel).toBeVisible();

    // Theme switcher panel (and mobile backdrop if present) stay completely unblurred
    const panelBlur = await page.locator('.theme-menu-desktop, .theme-ios-sheet').first().evaluate(el => {
      return window.getComputedStyle(el).backdropFilter;
    });
    expect(panelBlur).toBe('none');

    const backdrop = page.locator('.theme-sheet-backdrop');
    if (await backdrop.isVisible().catch(() => false)) {
      const backdropBlur = await backdrop.evaluate(el => window.getComputedStyle(el).backdropFilter);
      expect(backdropBlur).toBe('none');
    }

    const initialTheme = await page.locator('html').getAttribute('data-theme');
    await wheel.focus();
    await wheel.press('ArrowUp');
    await expect.poll(async () => page.locator('html').getAttribute('data-theme')).not.toBe(initialTheme);

    const modeGroup = page.getByRole('radiogroup', {name: 'Color mode'});
    await modeGroup.getByRole('radio', {name: 'Light'}).click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'light');
    await modeGroup.getByRole('radio', {name: 'Dark'}).click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');

    await page.getByRole('button', {name: 'Done'}).click();
    await expect(wheel).toHaveCount(0);
  });

  test('History nav: list → case → slot replace → in-app Back and browser Back/Forward without duplicates', async ({page}) => {
    await boot(page, errors);
    await expect(page).toHaveURL(/#\/$/);
    const startLen = await page.evaluate(() => window.history.length);

    await openCases(page);
    await expect(page).toHaveURL(/#\/cases\/library$/);
    const listLen = await page.evaluate(() => window.history.length);
    expect(listLen).toBe(startLen + 1);

    // Scroll down on Core 41 list before opening a case
    await page.evaluate(() => window.scrollTo(0, 420));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(300);
    const savedListY = await page.evaluate(() => window.scrollY);

    // Click a case card already visible at the scrolled position so Playwright doesn't auto-scroll back to y=0 first
    await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('main button, main [role="button"]'));
      const target = cards.find(el => {
        const rect = el.getBoundingClientRect();
        return /F2L-\d+/.test(el.textContent || '') && rect.top >= 110 && rect.bottom <= window.innerHeight - 90;
      });
      if (!target) throw new Error('No visible F2L case card found at scrolled position');
      (target as HTMLElement).click();
    });
    await expect(page.locator('.cd-screen')).toBeVisible();
    await expect(page).toHaveURL(/#\/case\/\d+$/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    const caseLen = await page.evaluate(() => window.history.length);
    expect(caseLen).toBe(listLen + 1);

    // Changing slot replaces the current history entry instead of pushing a new one
    const slotGroup = page.getByRole('radiogroup', {name: /slot/i}).first();
    if (await slotGroup.isVisible().catch(() => false)) {
      await slotGroup.getByRole('radio', {name: /Back Left|BL/i}).click();
      await expect(page).toHaveURL(/#\/case\/\d+\?slot=BL$/);
      expect(await page.evaluate(() => window.history.length)).toBe(caseLen);
    }

    // In-app Back returns to Cases list and restores scroll without adding a duplicate entry
    await page.getByRole('button', {name: 'Back to case library'}).click();
    await expect(page.getByRole('heading', {name: 'Cases', exact: true})).toBeVisible();
    await expect(page).toHaveURL(/#\/cases\/library$/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(Math.max(180, savedListY - 40));

    // Browser forward returns to case detail, then browser back returns to list
    await page.goForward();
    await expect(page.locator('.cd-screen')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', {name: 'Cases', exact: true})).toBeVisible();
    await expect(page).toHaveURL(/#\/cases\/library$/);
  });

  test('History nav: library tabs preserve scroll and support browser back', async ({page}) => {
    await boot(page, errors);
    await openLibrary(page);
    await expect(page).toHaveURL(/#\/cases\/library$/);
    await page.evaluate(() => window.scrollTo(0, 420));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(300);
    await page.getByRole('button', {name: 'Advanced F2L'}).evaluate(button => (button as HTMLButtonElement).click());
    await expect(page).toHaveURL(/#\/cases\/advanced$/);
    if (hasArchive) await expect(page.locator('.lib-open:visible')).toHaveCount(54);
    else await expect(page.getByRole('button', {name: 'Retry'})).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(10);
    await page.goBack();
    await expect(page).toHaveURL(/#\/cases\/library$/);
    await expect(page.locator('.lib-open:visible')).toHaveCount(41);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(300);
    await page.goForward();
    await expect(page).toHaveURL(/#\/cases\/advanced$/);
  });

  test('Favourites, recognition and custom drills keep same-slot cases distinct', async ({page}) => {
    await boot(page, errors);
    await openLibrary(page);
    const button = (name: string) => page.getByRole('button', {name, exact: true});
    await button('Favourite F2L-1').click();
    await button('Favourites').click();
    const cards = page.locator('.lib-open:visible');
    await expect(cards).toHaveCount(1);
    await button('Favourites').click();
    await button('Recognition mode').click();
    await expect(cards.first().locator('.font-mono')).toHaveCount(0);
    await cards.first().click({delay: 600});
    await cards.nth(1).click();
    await button('Drill 2 · FR').click();
    await button('5').click();
    await page.getByRole('switch', {name: 'Timer'}).click();
    await button('Start Drill').click();
    for (let i = 0; i < 5; i++) await button('Good').click();
    await expect(button('Mark learned')).toHaveCount(2);
    await button('Mark learned').first().click();
    await button('Done').click();
    await expect(cards.first().locator('[data-done=true]')).toHaveCount(1);
    await expect(cards.nth(1).locator('[data-done=true]')).toHaveCount(0);
  });

  test('History nav: Practice → case → back works for both in-app Back and browser Back', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    await expect(page).toHaveURL(/#\/practice$/);

    const modeTabs = page.getByRole('tablist', {name: 'Practice tool mode'});
    await modeTabs.getByRole('tab', {name: 'Drill'}).click();
    await expect(modeTabs.getByRole('tab', {name: 'Drill'})).toHaveAttribute('aria-selected', 'true');

    const active = page.locator('.pr-active-screen');
    const drillCaseBadge = (await active.locator('span.t-btn-accent-soft').first().textContent())?.trim() || '';

    await page.getByRole('button', {name: /Open .* walkthrough/i}).click();
    await expect(page.locator('.cd-screen')).toBeVisible();
    await expect(page).toHaveURL(/#\/(case|advanced)\//);

    // Browser Back returns to Practice in Drill mode with the same case
    await page.goBack();
    await expect(page).toHaveURL(/#\/practice$/);
    await expect(modeTabs.getByRole('tab', {name: 'Drill'})).toHaveAttribute('aria-selected', 'true');
    await expect(active.locator('span.t-btn-accent-soft').first()).toHaveText(drillCaseBadge);

    // Open again and use in-app Back to Drill without duplicating history
    await page.getByRole('button', {name: /Open .* walkthrough/i}).click();
    await expect(page.locator('.cd-screen')).toBeVisible();
    await page.getByRole('button', {name: 'Back to Drill'}).click();
    await expect(page).toHaveURL(/#\/practice$/);
    await expect(modeTabs.getByRole('tab', {name: 'Drill'})).toHaveAttribute('aria-selected', 'true');
    await expect(active.locator('span.t-btn-accent-soft').first()).toHaveText(drillCaseBadge);
  });

  test('History nav: Settings → back returns to originating page via in-app Back and browser Back', async ({page}) => {
    await boot(page, errors);
    await openCases(page);
    await expect(page).toHaveURL(/#\/cases\/library$/);

    await page.getByRole('button', {name: 'Settings'}).click();
    await expect(page.getByRole('heading', {name: 'Settings', level: 1})).toBeVisible();
    await expect(page).toHaveURL(/#\/settings$/);

    // In-app Back returns to Cases
    await page.getByRole('button', {name: 'Return to Cases'}).click();
    await expect(page.getByRole('heading', {name: 'Cases', exact: true})).toBeVisible();
    await expect(page).toHaveURL(/#\/cases\/library$/);

    // Open Settings again and hit browser Back
    await page.getByRole('button', {name: 'Settings'}).click();
    await expect(page.getByRole('heading', {name: 'Settings', level: 1})).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', {name: 'Cases', exact: true})).toBeVisible();
    await expect(page).toHaveURL(/#\/cases\/library$/);
  });

  test('Mobile (<768px) disables backdrop-filter blur on header, bottom nav, and practice buttons', async ({page}, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'mobile viewport check');
    await boot(page, errors);

    const headerBlur = await page.locator('.app-top-chrome.t-nav').evaluate(el => window.getComputedStyle(el).backdropFilter);
    expect(headerBlur).toBe('none');

    const bottomNavBlur = await page.locator('.mb-nav').evaluate(el => window.getComputedStyle(el).backdropFilter);
    expect(bottomNavBlur).toBe('none');

    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    await expect(page.locator('.pr-btn-gotit').first()).toBeVisible();
    const gotItBlur = await page.locator('.pr-btn-gotit').first().evaluate(el => window.getComputedStyle(el).backdropFilter);
    expect(gotItBlur).toBe('none');
  });

  test('Onboarding walks through 4 steps including daily goal and live theme switching', async ({page}) => {
    await page.goto('/', {waitUntil: 'domcontentloaded'});
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Step 1 / 4')).toBeVisible();

    await dialog.getByRole('button', {name: 'Continue'}).click();
    await expect(dialog.getByText('Step 2 / 4')).toBeVisible();
    await expect(dialog.getByText('Four slots, clear progress')).toBeVisible();

    await dialog.getByRole('button', {name: 'Continue'}).click();
    await expect(dialog.getByText('Step 3 / 4')).toBeVisible();
    await dialog.getByRole('button', {name: '30 reps'}).click();
    await expect(dialog.getByRole('button', {name: '30 reps'})).toHaveAttribute('aria-pressed', 'true');

    await dialog.getByRole('button', {name: 'Continue'}).click();
    await expect(dialog.getByText('Step 4 / 4')).toBeVisible();
    await dialog.getByRole('radio', {name: 'Light'}).click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'light');

    await dialog.getByRole('button', {name: 'Start Training'}).click();
    await expect(dialog).toBeHidden();
  });

  test('Drill Reps label sits inside the scroll wheel and aligns flush with Play and Restart', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    await page.getByRole('tablist', {name: 'Practice tool mode'}).getByRole('tab', {name: 'Drill'}).click();

    const wheel = page.locator('.ios-drum.reps-wheel');
    await expect(wheel).toBeVisible();
    const header = wheel.locator('.ios-drum-header');
    await expect(header).toHaveText('Reps');
    await expect(header.locator('svg')).toBeVisible();
    await expect(header).not.toContainText('×');

    const playBtn = page.getByRole('button', {name: 'Play', exact: true});
    const restartBtn = page.getByRole('button', {name: 'Restart drill set'});
    const [wheelBox, playBox, restartBox] = await Promise.all([
      wheel.boundingBox(),
      playBtn.boundingBox(),
      restartBtn.boundingBox(),
    ]);
    expect(wheelBox && playBox && restartBox).toBeTruthy();
    expect(Math.abs(wheelBox!.y - playBox!.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(wheelBox!.y - restartBox!.y)).toBeLessThanOrEqual(2);
  });
});
