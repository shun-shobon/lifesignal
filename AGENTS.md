# Repository Guidelines

## Project Structure & Module Organization
- `app/`: Expo Router routes. `app/_layout.tsx` defines navigation, `app/index.tsx` is the home screen. Add new screens as files or folders under `app/`.
- `assets/images/`: app icons, splash, and web favicon referenced from `app.json`.
- `app-example/`: archived starter after reset; includes sample components/hooks and `app-example/scripts/reset-project.js`.
- Config: `app.json` (Expo config), `eslint.config.js`, `tsconfig.json`, `expo-env.d.ts`, `pnpm-workspace.yaml`.

## Build, Test, and Development Commands
- `npm install` / `pnpm install`: install dependencies (lockfile is `pnpm-lock.yaml` if using pnpm).
- `npm run start`: run Expo dev server (`expo start`).
- `npm run ios` / `npm run android` / `npm run web`: launch platform-specific dev clients.
- `npm run lint`: run Expo ESLint rules.
- `npm run reset-project`: reset the template (expects `scripts/reset-project.js`; if missing, see `app-example/scripts/reset-project.js`).

## Coding Style & Naming Conventions
- TypeScript + React Native; follow Expo Router conventions.
- Use 2-space indentation and double quotes as in `app/` files; keep components functional.
- Route files: `app/` maps to screens (e.g., `app/profile.tsx` -> `/profile`); use `_layout.tsx` for nested stacks.
- Lint with `npm run lint` before commit.

## Testing Guidelines
- No test framework configured yet. If you add tests, prefer `__tests__/` or `*.test.tsx`/`*.spec.tsx` near the feature and document the runner in `package.json`.

## Commit & Pull Request Guidelines
- Git history is minimal (`feat: reset app`, `Initial commit`); no enforced convention.
- Recommended: short, present-tense messages; optionally `type: summary` (feat/fix/chore).
- PRs should include: purpose, test steps (or “not tested”), and screenshots/GIFs for UI changes.

## Configuration & Environment Notes
- Expo config lives in `app.json` (icons, splash, typed routes, new architecture).
- `tsconfig.json` enables strict TypeScript and `@/*` path alias.
