import {expect, test, type Page} from '@playwright/test';

const STATE_KEY = 'f2lTrainerState';

async function boot(page: Page, errors: string[], skipOnboarding = true) {
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  await expect(page.locator('#root[data-f2l-runtime-mounted="true"]')).toBeAttached({timeout: 20_000});
  if (skipOnboarding) {
    const skipBtn = page.getByRole('button', {name: /Skip setup/i});
    if (await skipBtn.isVisible().catch(() => false)) {
      await skipBtn.click();
    }
  }
}

async function openFirstCase(page: Page) {
  await page.getByRole('button', {name: 'Cases', exact: true}).last().click();
  await page.getByText('F2L-1', {exact: true}).first().click();
  await expect(page.locator('.cd-screen')).toBeVisible();
}

test.describe('F2L Flow', () => {
  let errors: string[];
  test.beforeEach(async ({page}) => {
    errors = [];
  });
  test.afterEach(() => expect(errors, 'uncaught page errors').toEqual([]));

  test('starts fresh with honest 3-step onboarding and New to F2L explainer', async ({page}) => {
    await boot(page, errors, false);
    await expect(page.getByRole('dialog', {name: /Pick your bottom cross color/i})).toBeVisible();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), STATE_KEY);
    const learned = Object.values((saved?.learnStatus ?? {}) as Record<string, string>).filter(value => value === 'Learned');
    expect(learned).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as {__F2L_SEED_STATE__: unknown}).__F2L_SEED_STATE__)).toBeNull();

    // Check "New to F2L?" one-screen explainer branch
    await page.getByRole('button', {name: /New to F2L\?/i}).click();
    await expect(page.getByRole('heading', {name: /What is F2L\?/i})).toBeVisible();
    await page.getByRole('button', {name: /Back to setup/i}).click();

    // Complete 3-step onboarding with Yellow cross
    await page.getByRole('button', {name: /Yellow/i}).click();
    await page.getByRole('button', {name: 'Continue'}).click();
    await expect(page.getByRole('heading', {name: /Four slots\. Zero wasted rotations\./i})).toBeVisible();
    await page.getByRole('button', {name: 'Continue'}).click();
    await expect(page.getByRole('heading', {name: /Learned vs\. Mastered/i})).toBeVisible();
    await page.getByRole('button', {name: /Start Training/i}).click();

    // Home screen stays focused: headline + Next up only
    await expect(page.getByText('Build faster, smoother F2L')).toBeVisible();
    await expect(page.getByText('41 cases. Every slot angle. It tells you what to drill next.')).toBeVisible();
    await expect(page.getByText('0 of 41 cases learned')).toBeVisible();
    await expect(page.getByText(/Next up · Starter track/i)).toBeVisible();
    await expect(page.getByText('/164')).toHaveCount(0);
    await expect(page.getByText(/SM-2/i)).toHaveCount(0);
  });

  test('leaving a drill pauses it and Home shows Resume drill', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: /Start drill/i}).click();
    await expect(page.getByText('Consecutive correct', {exact: true})).toBeVisible();

    // Navigate away to Cases, then Home
    await page.getByRole('button', {name: 'Cases', exact: true}).last().click();
    await expect(page.getByRole('tab', {name: 'Core 41'})).toBeVisible();

    await page.getByRole('button', {name: 'Home', exact: true}).last().click();
    await expect(page.getByRole('region', {name: 'Resume paused drill'})).toBeVisible();
    await page.getByRole('button', {name: /Resume drill/i}).click();
    await expect(page.getByText('Consecutive correct', {exact: true})).toBeVisible();
  });

  test('case screen: header, status, player and algorithms', async ({page}) => {
    await boot(page, errors);
    await openFirstCase(page);
    await expect(page.getByRole('heading', {name: 'F2L-1', level: 1})).toBeVisible();
    await expect(page.getByText('of 41')).toBeVisible();
    await expect(page.getByText('0 of 4 slots')).toBeVisible();
    await expect(page.getByRole('heading', {name: 'Your algorithms'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Previous case'})).toBeDisabled();

    const status = page.getByRole('radiogroup', {name: 'Learning status'});
    await status.getByRole('radio', {name: 'Learning'}).click();
    await expect(status.getByRole('radio', {name: 'Learning'})).toHaveAttribute('aria-checked', 'true');

    const mode = page.getByRole('radiogroup', {name: 'Sequence to play'});
    await expect(mode.getByRole('radio', {name: 'Solve'})).toHaveAttribute('aria-checked', 'true');
    await mode.getByRole('radio', {name: 'Setup'}).click();
    await expect(mode.getByRole('radio', {name: 'Setup'})).toHaveAttribute('aria-checked', 'true');
    await mode.getByRole('radio', {name: 'Solve'}).click();

    await page.getByRole('button', {name: 'Play', exact: true}).click();
    await expect(page.getByRole('button', {name: 'Pause', exact: true})).toBeVisible();
    await expect(page.locator('.cd-meta')).toContainText('/4', {timeout: 10_000});

    const rows = page.locator('.cd-alg');
    await expect(rows).toHaveCount(2);
    const second = rows.nth(1);
    const secondAlg = (await second.locator('.cd-alg-text').textContent())!.trim();
    await page.getByRole('button', {name: `Play ${secondAlg} on the cube`}).click();
    await expect(page.locator('.cd-moves')).toContainText(secondAlg.split(' ')[0]);

    await page.getByRole('radio', {name: `Make ${secondAlg} your preferred algorithm`}).click();
    await expect(second).toHaveClass(/is-active/);
    await expect(page.getByRole('button', {name: 'Restore originals'})).toBeVisible();

    await page.getByRole('button', {name: 'Next case'}).click();
    await expect(page.getByRole('heading', {name: 'F2L-2', level: 1})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Previous case'})).toBeEnabled();
  });

  test('case, Notation Guide and Practice share one cube box size', async ({page}) => {
    await boot(page, errors);
    const stageSize = async () => {
      await page.waitForTimeout(700);
      const box = (await page.locator('.t-stage').first().boundingBox())!;
      return [Math.round(box.width / 4), Math.round(box.height)];
    };
    await openFirstCase(page);
    const caseSize = await stageSize();
    await page.getByRole('button', {name: 'Back to case library'}).click();
    await page.getByRole('tab', {name: 'Notation Guide'}).click();
    await expect.poll(stageSize).toEqual(caseSize);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    await page.getByText('Smart Drill').first().click();
    await expect.poll(stageSize).toEqual(caseSize);
  });

  test('custom algorithms validate notation', async ({page}) => {
    await boot(page, errors);
    await openFirstCase(page);
    await page.getByRole('button', {name: 'Add custom algorithm'}).click();
    const input = page.getByLabel('Custom algorithm');
    await input.fill('Q W E');
    await page.getByRole('button', {name: 'Add', exact: true}).click();
    await expect(page.locator('.cd-error')).toContainText("Use moves like R U R' U2 r M x.");
    await input.fill("y U' L' U L");
    await page.getByRole('button', {name: 'Add', exact: true}).click();
    await expect(page.locator('.cd-alg')).toHaveCount(3);
    await expect(page.getByRole('button', {name: 'Delete custom algorithm'})).toBeVisible();
  });

  test('Practice houses Scramble & Metronome tool cleanly', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    await page.getByRole('tab', {name: /Scramble & Metronome/i}).click();
    await page.getByRole('button', {name: 'Generate new scramble'}).click();
    const scramble = (await page.getByLabel('Current 3 by 3 scramble').textContent())!.trim().split(/\s+/);
    expect(scramble).toHaveLength(20);
    for (const [index, move] of scramble.entries()) {
      expect(move).toMatch(/^[URFDLB](2|')?$/);
      if (index > 0) expect(move[0]).not.toBe(scramble[index - 1][0]);
    }
    const bpm = page.getByLabel('Metronome tempo in BPM (1 to 999)');
    await bpm.fill('90');
    await bpm.blur();
    await expect(page.getByText('1.50 TPS')).toBeVisible();
    await page.getByRole('button', {name: 'Increase tempo by 5 BPM'}).click();
    await expect(bpm).toHaveValue('95');
  });

  test('keyboard shortcuts cheat sheet, Progress empty states & share modal, Settings About/Backup', async ({page}) => {
    await boot(page, errors);

    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', {name: /Keyboard Shortcuts/i})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', {name: /Keyboard Shortcuts/i})).toBeHidden();

    await page.getByRole('button', {name: 'Progress', exact: true}).last().click();
    await expect(page.getByRole('heading', {name: 'Mastery', level: 2})).toBeVisible();
    await expect(page.getByRole('heading', {name: 'Rhythm', level: 2})).toBeVisible();
    await expect(page.getByRole('heading', {name: 'Speed & efficiency', level: 2})).toBeVisible();
    await expect(page.getByRole('button', {name: 'What is Learned?'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'What is Mastered?'})).toBeVisible();
    await expect(page.getByText('Cases worth drilling next')).toBeVisible();
    await expect(page.getByText(/Efficiency/i).first()).toBeVisible();
    await expect(page.getByText('/164')).toHaveCount(0);
    await expect(page.getByText(/SM-2|\bSRS\b|supermemo/i)).toHaveCount(0);
    await page.getByRole('button', {name: /Share Card/i}).click();
    await expect(page.getByRole('dialog', {name: /Share Progress Card/i})).toBeVisible();
    await expect(page.getByRole('button', {name: /Download PNG/i})).toBeVisible();
    await page.getByRole('button', {name: 'Close share preview'}).click();

    await page.getByRole('button', {name: 'Settings'}).click();
    await expect(page.getByText('Backup & Restore')).toBeVisible();
    await expect(page.getByText('v1.0.0').first()).toBeVisible();
    await expect(page.getByText('/164')).toHaveCount(0);
    await expect(page.getByText(/SM-2/i)).toHaveCount(0);
    await expect(page.getByRole('link', {name: /Send Feedback on GitHub/i})).toHaveAttribute(
      'href',
      'https://github.com/Soloveterann/Flow/issues',
    );
  });

  test('Strict Blind mode with Solution Lock and Recognition Flashcard Quiz', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();

    await page.getByRole('button', {name: /Strict Blind:/i}).click();
    await page.getByRole('button', {name: /Solution Lock:/i}).click();
    await page.getByText('Smart Drill').first().click();

    await expect(page.getByText('Blind recognition active — setup notation hidden')).toBeVisible();
    const lockedBtn = page.getByRole('button', {name: /Solution locked/i});
    await expect(lockedBtn).toBeDisabled();
    await page.getByRole('button', {name: /Pause \/ Exit/i}).click();
    await page.getByRole('button', {name: /End Session/i}).click();

    await page.getByRole('button', {name: /Recognition Quiz/i}).click();
    await page.getByRole('button', {name: /Start Recognition Quiz/i}).click();
    await expect(page.getByRole('heading', {name: 'Recognition Quiz', level: 1})).toBeVisible();

    const firstChoice = page.getByLabel('Case choices').getByRole('button').first();
    await firstChoice.click();
    await expect(page.getByRole('button', {name: /Next Card/i})).toBeVisible();
    await page.getByRole('button', {name: /Finish Round/i}).click();
    await expect(page.getByRole('heading', {name: 'Recognition Complete', level: 1})).toBeVisible();
    await expect(page.getByText('Round PB')).toBeVisible();

    await page.getByRole('button', {name: 'Progress', exact: true}).last().click();
    await expect(page.getByText('Recognition flashcard speed')).toBeVisible();
    await expect(page.getByText('Recognition PB')).toBeVisible();
  });

  test('Show alternatives expands verbatim and Advanced cases are opt-in with separate counter', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Cases', exact: true}).last().click();

    // Advanced tab is hidden by default for beginners
    await expect(page.getByRole('tab', {name: 'Advanced cases'})).toHaveCount(0);

    // Expand alternatives inside F2L-1
    await page.getByText('F2L-1', {exact: true}).first().click();
    await expect(page.locator('.cd-alg')).toHaveCount(2);
    const expandBtn = page.getByRole('button', {name: /Show alternatives \(46 more\)/i});
    await expect(expandBtn).toBeVisible();
    await expandBtn.click();
    await expect(page.locator('.cd-alg')).toHaveCount(48);

    // Filter inside expanded list
    await page.getByLabel('Filter algorithms').fill("M'");
    const filteredCount = await page.locator('.cd-alg').count();
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThan(48);

    // Collapse back & return to Cases list
    await page.getByRole('button', {name: /Hide alternatives/i}).click();
    await expect(page.locator('.cd-alg')).toHaveCount(2);
    await page.getByRole('button', {name: 'Back to case library'}).click();

    // Toggle Advanced cases ON
    await page.getByRole('switch', {name: /Show advanced cases/i}).click();
    await page.getByRole('tab', {name: 'Advanced cases'}).click();
    await expect(page.getByRole('heading', {name: 'Advanced cases', level: 1})).toBeVisible();
    await expect(page.getByText('Advanced: 0 learned')).toBeVisible();
    await expect(page.getByText('/54')).toHaveCount(0);

    await page.getByText('AF2L-1', {exact: true}).first().click();
    await expect(page.getByRole('heading', {name: 'AF2L-1', level: 1})).toBeVisible();
    const advExpandBtn = page.getByRole('button', {name: /Show alternatives \(/i});
    if (await advExpandBtn.isVisible()) {
      await advExpandBtn.click();
    }
    await expect(page.getByText('not engine-verified')).toHaveCount(0);

    const advStatus = page.getByRole('radiogroup', {name: 'Learning status'});
    await advStatus.getByRole('radio', {name: 'Learned', exact: true}).click();
    await expect(advStatus.getByRole('radio', {name: 'Learned', exact: true})).toHaveAttribute('aria-checked', 'true');

    // Verify Standard learnStatus remained untouched & core Home headline stays 0 of 41
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), STATE_KEY);
    expect(saved?.advancedLearnStatus?.['1']).toBe('Learned');
    expect(saved?.learnStatus?.['1']).toBeUndefined();

    await page.getByRole('button', {name: 'Back to advanced cases'}).click();
    await expect(page.getByText('Advanced: 1 learned')).toBeVisible();

    await page.getByRole('button', {name: 'Home', exact: true}).last().click();
    await expect(page.getByText('0 of 41 cases learned')).toBeVisible();
  });

  test('Reset progress returns to a coherent Home state with no stale resume card', async ({page}) => {
    await boot(page, errors, false);
    await expect(page.getByRole('dialog', {name: /Pick your bottom cross color/i})).toBeVisible();
    await page.getByRole('button', {name: 'Continue'}).click();
    await page.getByRole('button', {name: 'Continue'}).click();
    await page.getByRole('button', {name: /Start Training/i}).click();

    // Start a drill and record one graded attempt
    await page.getByRole('button', {name: /Start drill/i}).click();
    await expect(page.getByText('Consecutive correct', {exact: true})).toBeVisible();
    await page.getByRole('button', {name: 'Correct', exact: true}).click();

    // Open Settings and trigger Reset progress with confirmation
    await page.getByRole('button', {name: 'Settings'}).click();
    await page.getByRole('button', {name: /Reset slot mastery journey/i}).click();
    await expect(page.getByRole('dialog', {name: /Start a new practice journey\?/i})).toBeVisible();
    await page.getByRole('button', {name: 'Reset mastery', exact: true}).click();

    // Assert coherent Home state after reset
    await expect(page.getByText('0 of 41 cases learned')).toBeVisible();
    await expect(page.getByRole('region', {name: 'Next up'})).toBeVisible();
    await expect(page.getByRole('button', {name: /Start drill/i})).toBeVisible();
    await expect(page.getByRole('region', {name: 'Resume paused drill'})).toHaveCount(0);
  });

  test('Algorithm intelligence: HTM/QTM/STM, favourite, comfort/notes persistence, and Compare modal', async ({page}) => {
    await boot(page, errors);
    await openFirstCase(page);
    await expect(page.locator('.cd-alg-meta').first()).toContainText('HTM');
    await expect(page.locator('.cd-alg-meta').first()).toContainText('QTM');
    await expect(page.locator('.cd-alg-meta').first()).toContainText('STM');

    // Favourite first algorithm and record comfort + note
    const firstAlg = (await page.locator('.cd-alg-text').first().textContent())!.trim();
    const firstFav = page.getByRole('button', {name: `Favourite ${firstAlg}`, exact: true});
    await firstFav.click();
    await expect(page.getByRole('button', {name: `Remove ${firstAlg} from favourites`, exact: true})).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.getByRole('button', {name: /Notes and comfort for /i}).first().click();
    await page.getByRole('button', {name: '4', exact: true}).click();
    await page.getByPlaceholder(/Right index push/i).fill('Index push U');
    await page.getByRole('button', {name: 'Done', exact: true}).click();
    await expect(page.getByText(/Comfort 4\/5/i)).toBeVisible();
    await expect(page.getByText(/Finger trick: Index push U/i)).toBeVisible();

    // Open side-by-side comparison modal
    await page.getByRole('button', {name: 'Compare', exact: true}).click();
    const compareDialog = page.getByRole('dialog', {name: /Compare algorithms/i});
    await expect(compareDialog).toBeVisible();
    await expect(compareDialog.getByText('HTM (outer turns)').first()).toBeVisible();
    await expect(compareDialog.getByText('STM (slice turns)').first()).toBeVisible();
    await page.getByRole('button', {name: 'Close comparison'}).click();

    // Reload and verify metadata persisted
    await page.reload();
    await expect(page.locator('#root[data-f2l-runtime-mounted="true"]')).toBeAttached({timeout: 20_000});
    await openFirstCase(page);
    await expect(page.getByText(/Comfort 4\/5/i)).toBeVisible();
    await expect(page.getByText(/Finger trick: Index push U/i)).toBeVisible();
  });

  test('Coaching Hub drills, lessons completion, Cube Mode, and Progress insights', async ({page}) => {
    await boot(page, errors);
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    await page.getByRole('tab', {name: 'Coaching', exact: true}).click();

    // Cross+1 challenge
    await expect(page.getByRole('heading', {name: 'Cross+1 Challenge'})).toBeVisible();
    await page.getByRole('button', {name: /No pause \(clean Cross\+1\)/i}).click();
    await expect(page.getByText(/Logged: smooth Cross\+1 transition!/i)).toBeVisible();

    // Hidden-piece deduction (answer verified against cube engine)
    await page.getByRole('tab', {name: /Piece Deduction/i}).click();
    await expect(page.getByRole('heading', {name: 'Hidden-Piece Deduction'})).toBeVisible();
    await page.getByRole('button', {name: /Reveal answer/i}).click();
    await expect(page.getByText(/Answer revealed \(not scored as correct\)/i)).toBeVisible();

    // Algorithm recall
    await page.getByRole('tab', {name: /Alg Recall/i}).click();
    await expect(page.getByRole('heading', {name: 'Algorithm Recall'})).toBeVisible();
    await page.getByRole('button', {name: /Reveal preferred algorithm/i}).click();
    await expect(page.getByText(/Revealed solution cannot be scored as a clean recall/i)).toBeVisible();

    // Lessons (7 structured lessons)
    await page.getByRole('tab', {name: /Lessons \(7\)/i}).click();
    await expect(page.getByRole('heading', {name: 'Keyhole F2L'})).toBeVisible();
    await page.getByRole('button', {name: 'Mark complete'}).click();
    await expect(page.getByText('1/7 completed')).toBeVisible();

    // Settings: Standard Cube Mode default + real Smart Cube pairing controls & MAC validation
    await page.getByRole('button', {name: 'Settings'}).click();
    await expect(page.getByText('Cube Mode & Hardware')).toBeVisible();
    await expect(page.getByRole('radio', {name: /Standard Cube Mode/i})).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('radio', {name: /Smart Cube Mode/i}).click();
    await expect(page.getByText(/Web Bluetooth/i).first()).toBeVisible();
    await expect(page.getByRole('button', {name: /Connect GAN \/ MoYu AI Cube/i})).toBeVisible();
    await expect(page.getByRole('button', {name: /Connect GoCube \/ Giiker \/ Other/i})).toBeVisible();
    const macInput = page.getByLabel(/Optional GAN \/ MoYu MAC address/i);
    await macInput.fill('not-a-valid-mac');
    await page.getByRole('button', {name: 'Save MAC'}).click();
    await expect(page.getByText(/Enter a valid 12-hex-digit MAC address/i)).toBeVisible();
    await macInput.fill('aa-bb-cc-dd-ee-ff');
    await page.getByRole('button', {name: 'Save MAC'}).click();
    await expect(page.getByText('Saved AA:BB:CC:DD:EE:FF locally.')).toBeVisible();
    await page.getByRole('button', {name: /Return to Standard Mode/i}).click();

    // Progress shows logged coaching stats and honest empty insights
    await page.getByRole('button', {name: 'Progress', exact: true}).last().click();
    await expect(page.getByRole('heading', {name: 'Coaching insights'})).toBeVisible();
    await expect(page.getByRole('heading', {name: /Solve times & consistency/i})).toBeVisible();
    await expect(page.getByText('1/7')).toBeVisible();
    await expect(page.getByText(/SM-2|\bSRS\b|supermemo/i)).toHaveCount(0);
  });

  test('Finger Trick Studio: Practice sub-tab, Library, Sequences, Drills, and Case Detail modal', async ({page}) => {
    await boot(page, errors);

    // Practice -> Finger Tricks sub-tab
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    await page.getByRole('tab', {name: 'Finger Tricks', exact: true}).click();
    await expect(page.getByRole('heading', {name: 'Finger Trick Studio'})).toBeVisible();

    // Library -> switch to Grips view
    await page.getByRole('button', {name: 'Grips', exact: true}).click();
    await expect(page.getByRole('heading', {name: 'Home Grip'})).toBeVisible();

    // Triggers & F2L tab -> switch variant
    await page.getByRole('tab', {name: 'Triggers & F2L'}).click();
    await expect(page.getByRole('heading', {name: /Sexy Move/i})).toBeVisible();
    await page.getByRole('button', {name: 'Beginner', exact: true}).click();
    await expect(page.getByRole('button', {name: 'Beginner', exact: true})).toHaveAttribute('aria-pressed', 'true');

    // Drills tab -> mark first drill complete & verify persistence
    await page.getByRole('tab', {name: /Drills \(0\/10\)/i}).click();
    await page.getByRole('button', {name: 'Mark complete'}).click();
    await expect(page.getByRole('tab', {name: /Drills \(1\/10\)/i})).toBeVisible();

    // Cases -> F2L-1 -> Finger Tricks modal -> handedness switcher + playback step + reload persistence
    await openFirstCase(page);
    await page.getByRole('button', {name: 'Finger Tricks', exact: true}).first().click();
    const dialog = page.getByRole('dialog', {name: /Finger Tricks — F2L-1/i});
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', {name: 'Left-handed', exact: true}).click();
    await expect(dialog.getByRole('button', {name: 'Left-handed', exact: true})).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', {name: 'Close Finger Trick Studio'}).click();
    await expect(dialog).toBeHidden();

    // Reload and confirm drill completion + left-handed preference persisted
    await page.reload();
    await expect(page.locator('#root[data-f2l-runtime-mounted="true"]')).toBeAttached({timeout: 20_000});
    await page.getByRole('button', {name: 'Practice', exact: true}).last().click();
    await page.getByRole('tab', {name: 'Finger Tricks', exact: true}).click();
    await expect(page.getByRole('tab', {name: /Drills \(1\/10\)/i})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Left-handed', exact: true})).toHaveAttribute('aria-pressed', 'true');
  });
});
