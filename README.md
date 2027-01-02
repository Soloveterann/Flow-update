# F2L Flow

A local-first CFOP F2L case reference and learning app.

[Training update, release notes and optional cloud setup](docs/TRAINING.md)

## Features

- **Home:** a suggested next case and a quick way to resume where you left off.
- **Cases:** 41 Standard and 54 Advanced F2L cases across four slot positions. The archive contains 1,618 Standard and 677 Advanced algorithm entries.
- **Case details:** 3D walkthroughs, move counts, algorithm alternatives, custom algorithms, favourites, comfort ratings, notes and learning status.
- **Practice:** four rotation-free scrambles per case and slot, optional 3D preview, built-in timer (on by default, with optional 15s inspection), blind recall, random AUF, and subgroup/status filters.
- **Notation Guide:** learn what each move means.
- **Settings:** themes and light/dark mode, cross colour, sound and haptics, keyboard shortcuts, and JSON backup and restore.
- **Smart cube (optional):** Web Bluetooth support, in browsers that offer it.
- **Offline:** install as a PWA; progress stays in your browser.

## Live app

**https://soloveterann.github.io/Flow-update/**

Open the app online once and let it finish loading so the service worker can cache its shell and assets. On iPhone, open the link in Safari and choose **Share → Add to Home Screen**. Progress and settings are saved in that browser profile; they stay local unless you enable sync on a configured build. Clearing website data removes the locally saved state and offline cache.

## Development

Prerequisite: Node.js 22 or newer.

```sh
npm ci --no-audit --no-fund
npm run dev       # local dev server at http://localhost:3000
npm run lint      # TypeScript type-check
npm test          # Vitest unit and regression tests
npm run build     # production build and service-worker generation
npm run test:e2e  # Playwright tests (mobile and desktop)
```

Run `npm run build` before `npm run test:e2e`. Playwright starts a local Vite preview server and runs the suite in mobile and desktop Chromium projects.

## App structure

- `index.html` is the Vite entry document. It supplies the app metadata, social share tags, structured data, and initial loading splash.
- `src/main.tsx` is the production entry point. It registers the service worker, mounts the React app inside an error boundary, and removes the splash after startup.
- `src/App.tsx` connects the main pages, navigation, dialogs, and app-level actions.
- `src/pages/` and `src/components/` contain the page and reusable UI components. `src/state/useAppState.ts` manages app state, while `src/data/` and `src/domain/` hold data and domain logic, including local persistence.
- `src/styles/` contains the app styles. Vite uses the React and Tailwind CSS plugins configured in `vite.config.ts`.
- `scripts/generate-service-worker.mjs` creates a versioned service worker that precaches the production build (excluding unused non-3x3 puzzle chunks and the social share card) under the GitHub Pages project path.

## Tests

Keep the three JSON files in `public/assets/aistudio/` together. Run `npm test` to verify the full library and all 1,520 practice scrambles. If the practice deck is absent at build time, the app falls back to 656 Standard scrambles. Regenerate that fallback with `node scripts/generate-prebaked-scrambles.mjs --standard` on Node 24 after changing the built-in setups.

`tests/` contains Vitest checks for case data, themes, algorithms, practice scrambles, coach helpers and saved-state handling.

`e2e/app.spec.ts` holds Playwright browser tests for the Home, Cases, Practice and Settings screens. The deployment workflow runs them on pushes, pull requests and manual runs; a failure blocks deployment.

## Deployment

GitHub Actions builds and deploys `dist/` to GitHub Pages. Pushes to `main` trigger `.github/workflows/deploy.yml`; the workflow can also be started manually from the Actions tab. The repository's Pages source must be **GitHub Actions**, not **Deploy from a branch**.

## Offline use

The first launch needs an internet connection so the service worker can cache the app. After the cache is ready, the shell, app assets, icons, and bundled resources can load offline. Cases and locally saved progress work without a connection; browser features that require network access remain unavailable while disconnected. The service worker is served under `/Flow-update/`, matching the GitHub Pages project URL, and stays within that path's scope.
