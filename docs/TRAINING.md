# Flow training update

## Release notes

- Home now offers Analytics and a Personal plan with 5, 10 or 15 minutes of active solving. Review prioritises recent misses, overdue slots, slower execution and declines in performance. A new account can start without history.
- Cases supports collections of Standard and Advanced slots. Select cases, save a named group, use a smart list or exchange collection JSON. Study & notes shows triggers, rotations, an effort estimate, finger hints, mirrors and comparisons. Swipe across the page outside the cube or controls to switch cases.
- Practice adds Challenges, Focus and Trainer session controls. Pause restarts the current attempt. Finishing a Trainer session clears its temporary statistics. Confirmed attempts stay in Analytics.
- Analytics includes activity, accuracy, trends, slot breakdowns, personal bests and CSV export. Advanced history begins with attempts recorded by this version. Older installations only recorded the most recent review per Advanced slot.
- Settings adds mastery goals, shortcuts, left-handed controls and optional cloud backup. Local JSON export works independently.
- Software rendering uses lighter previews. Tap 3D on Home to request rotation. If WebGL fails, the practice preview shows face tiles and a retry control.

## How scoring works

Learned is a manual flag. Mastery adds a star for each slot after five consecutive unassisted solves within six seconds by default. Split timing also requires recognition within two seconds. Adjust these in Goals & controls. Existing streaks carry over when upgrading. Changing the targets restarts streaks and keeps earned stars. A stopped Trainer clock gives immediate feedback. Choose a grade to record it permanently.

Recognition Sprint asks you to identify a case from the net. Its times count toward recognition statistics only when computing speed records. Weakest First uses review priority. Survival ends after three misses or hints. Blind Execution hides the prompt when timing starts. Daily Challenge uses ten cases. Rotationless Challenge checks the preferred solution for rotations and verifies its result.

Full F2L uses one setup and four ordered insertions. The simulator checks that each step preserves the cross and completed pairs. Follow the suggested order on a physical cube. Results are self-reported. The app cannot verify physical turns. Full F2L records a challenge result separately from individual case records.

The device keeps one paused challenge and the most recent unfinished quick drill. Reopen the same drill selection to resume. Trainer checkpoints up to 500 confirmed session entries and restores the order when the deck matches. Live clocks and transient checkpoints stay on the device. If storage is blocked or full, export a backup before leaving.

## Optional Supabase configuration

1. Create a Supabase project and run [the migration](../supabase/migrations/001_flow.sql) once in the SQL editor. Enable email sign-in and configure the site URL and permitted confirmation redirects for the actual deployment.
2. Copy [.env.example](../.env.example) to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using the project's public URL and `sb_publishable_` key. The official GitHub Pages build uses the public browser settings in src/training/supabaseConfig.ts. Other deployments can supply both variables at build time. Use the standard https://PROJECT_REF.supabase.co URL. Set the Supabase Auth site URL and allowed redirect to https://soloveterann.github.io/Flow-update/. Other hosts default to local-only when both variables are empty. Never place service-role credentials in a client bundle.
3. Rebuild and sign in through Settings → Cloud backup. Export local data first. Choose the device to upload or restore the latest revision. Both choices enable automatic sync. Restoring an older revision pauses it.
4. Check two separate accounts before production use. Confirm isolation, concurrent edits, offline reconnect, restore, sign-out and deletion using disposable data. Row-level security restricts reads by owner. The save function checks the expected revision. The UI shows up to 20 snapshots. Conflicting versions require a choice. There is no per-field merge.
5. Automatic checks run on visible Home and Settings pages with dialogs closed, after changes, on reconnect and every minute. Sign-out retains local data. Delete cloud account removes the account and its snapshots. The server checks for a recently issued token. Sign in again if prompted.

An unconfigured build works locally. Live authentication, database policies, sync and deletion require testing on a configured backend.

## Review checks

Run `npm run lint`, `npm test -- --testTimeout=60000` and `npm run build`. Run the Playwright suite with Chromium. For the looping Drill test, repeat with reduced motion enabled to exercise the paced instant-turn path. Verify Pause appears after the countdown and End session stops the cube even with Loop sets enabled.

The local review used Chromium with WebGL disabled for the broad mobile and desktop suite. Across runs, 49 distinct browser checks passed and the mobile-only blur check skipped on desktop. Separate mobile WebGL runs verified ending a looping drill under both motion preferences. The offline smoke check reloaded a previously installed build and opened Analytics, Challenges and Full F2L.

The before and after captures use the WebGL fallback at 390 and 1440 pixels. Home, Practice and Cases had no document-level horizontal overflow at 320, 375, 390, 430, 768, 1024 or 1440 pixels. Cumulative decoded JavaScript across those three pages dropped from 1,327,115 to 1,243,290 bytes in the unconfigured build. These figures exclude cached service worker traffic and do not measure download time. The Three.js vendor chunk still exceeds Vite's 500 kB warning threshold.

The optional build compiled with placeholder project values. A local PostgreSQL-compatible PGlite check with simulated Auth verified the migration, access restrictions, stale revision rejection and account deletion cascade. No live project was used.
