# Repository Guidelines

## Project Structure & Module Organization
- Monorepo layout:
  - `apps/mobile/`: Expo (React Native) app.
  - `apps/api/`: Cloudflare Worker API + dashboard (Vite + React).
  - `packages/schema/`: shared Zod schemas + types used by both apps.
- Mobile app (`apps/mobile/`)
  - `app/`: **Expo Router routes only** (`app/_layout.tsx`, `app/index.tsx`, etc).
  - `src/`: app logic/components/styles/features (do **not** put logic in `app/`).
  - `assets/`: icons/splash/web favicon referenced from `app.json`.
  - Config: `app.json`, `eslint.config.js`, `tsconfig.json`, `expo-env.d.ts`.
- API app (`apps/api/`)
  - `src/worker.ts`: Worker entry; registers routes.
  - `src/routes/`: Hono route modules.
  - `src/services/`: DB + domain logic.
  - `src/utils/`: shared helpers (time zone, intervals, batching).
  - `src/App.tsx`: dashboard UI (React).
  - Config: `vite.config.ts`, `drizzle.config.ts`, `tsconfig.json`.
- Workspace config: `pnpm-workspace.yaml`.

## Build, Test, and Development Commands
- Install (workspace root): `pnpm install` (lockfile: `pnpm-lock.yaml`).
- Mobile (`apps/mobile/`)
  - `npm run start`: Expo dev server (`expo start`).
  - `npm run ios` / `npm run android` / `npm run web`: platform dev clients.
  - `npm run lint`: Expo ESLint rules.
- API (`apps/api/`)
  - `npm run dev`: Worker dev server (Wrangler).
  - `npm run preview`: local Worker preview.
  - `npm run build`: Vite build (dashboard).
  - `npm run typecheck`: TypeScript type check.

## Coding Style & Naming Conventions
- TypeScript + React (RN + web). Keep components functional.
- Mobile: use 2-space indentation and double quotes as in existing `app/` files.
- Expo Router: route files live under `apps/mobile/app/` (e.g., `app/profile.tsx` -> `/profile`); use `_layout.tsx` for nested stacks.
- **Important**: keep non-route logic in `apps/mobile/src/` to avoid Expo Router warnings.

## Testing Guidelines
- No test framework configured yet. If you add tests, prefer `__tests__/` or `*.test.tsx`/`*.spec.tsx` near the feature and document the runner in `package.json`.

## Commit & Pull Request Guidelines
- Git history is minimal (`feat: reset app`, `Initial commit`); no enforced convention.
- Recommended: short, present-tense messages; optionally `type: summary` (feat/fix/chore).
- PRs should include: purpose, test steps (or “not tested”), and screenshots/GIFs for UI changes.

## Configuration & Environment Notes
- Mobile Expo config lives in `apps/mobile/app.json` (icons, splash, typed routes, new architecture).
- Mobile `tsconfig.json` uses strict TypeScript.
- API uses Worker bindings defined in Wrangler config (see `apps/api/`).
