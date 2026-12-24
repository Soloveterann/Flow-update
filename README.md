# F2L Flow

A local-first CFOP F2L trainer for learning, practicing, and reviewing cases:

- All 41 core F2L cases with 3D walkthroughs across four slot angles, plus optional advanced pairs
- A guided starter path, smart review drills, lessons, and coaching
- Solve timing, progress and mastery tracking, scramble generation, and a metronome lookahead tool
- An interactive finger-trick studio with 3D hand visualization, sequences, and focused drills
- An installable PWA with offline practice, local progress, and JSON backup and restore

## What makes Flow different

1. **Angle-complete drilling** — Practice all 41 F2L cases across every slot angle (FR, FL, BR, and BL), including back slots, so you recognize and execute pairs without unnecessary cube rotations.
2. **Smart review that decides what to practice** — A built-in spaced-repetition coach tracks your misses, timing, and recall intervals and surfaces the exact cases worth drilling next.
3. **Efficiency scoring** — Drills count cube rotations alongside accuracy and streaks, rewarding rotationless inserts and surfacing alternative algorithms for every slot.
4. **One beginner-to-advanced path** — Start with a guided starter track of the eight simplest inserts, then progress through all 41 core cases and optionally unlock trapped-piece advanced pairs inside the same Cases library.
5. **Offline-first PWA with no account** — Install it straight from the browser, train anywhere without a connection, and keep all progress locally with JSON backup and restore.

![F2L Flow screens: Home, Cases, case detail, Practice and Progress](docs/screenshots.jpg)

## Live app

**https://soloveterann.github.io/Flow-update/**

Open the app online once and let it finish loading so the service worker can cache its shell and assets. On iPhone, open the link in Safari and choose **Share → Add to Home Screen**. Progress and settings are saved in that browser profile; they are not shared between devices or browser profiles. Clearing website data removes the locally saved state and offline cache.

## Development

Prerequisite: Node.js 22 or newer.

```sh
npm ci --no-audit --no-fund
npm run dev       # local dev server at http://localhost:3000
npm run lint      # TypeScript type-check
npm test          # Vitest unit and regression tests
npm run build     # production build and service-worker generation
npm run test:e2e  # Playwright tests against the production build
```

Run `npm run build` before `npm run test:e2e`. Playwright starts a local Vite preview server and runs the suite in mobile and desktop Chromium projects.

## App structure

- `index.html` is the Vite entry document. It supplies the app metadata and initial loading splash.
- `src/main.tsx` is the production entry point. It registers the service worker, mounts the React app, and removes the splash after startup.
- `src/App.tsx` connects the main pages, navigation, dialogs, and app-level actions.
- `src/pages/` and `src/components/` contain the page and reusable UI components. `src/state/useAppState.ts` manages app state, while `src/data/` and `src/domain/` hold data and domain logic, including local persistence.
- `src/styles/` contains the app styles. Vite uses the React and Tailwind CSS plugins configured in `vite.config.ts`.
- `scripts/generate-service-worker.mjs` creates a versioned service worker that precaches the production build under the GitHub Pages project path.

## Tests

`tests/` contains Vitest checks for case data, themes, algorithms, scrambles, activity calculations, coach helpers, and state normalization. `e2e/app.spec.ts` exercises startup, Cases and case interactions, custom algorithms, cube-stage sizing across pages, metronome behavior, and the Reset progress → Home flow on mobile and desktop Chromium.

## Deployment

GitHub Actions builds and deploys `dist/` to GitHub Pages. Pushes to `main` trigger `.github/workflows/deploy.yml`; the workflow can also be started manually from the Actions tab. The repository's Pages source must be **GitHub Actions**, not **Deploy from a branch**.

## Offline use

The first launch needs an internet connection so the service worker can cache the app. After the cache is ready, the shell, app assets, icons, and bundled resources can load offline. Practice and locally saved progress work without a connection; browser features that require network access remain unavailable while disconnected. The service worker is served under `/Flow-update/`, matching the GitHub Pages project URL, and stays within that path's scope.
