# Agent guide

## Purpose

RMG Palette is the line-colour resource of Rail Map Toolkit. One repository serves four roles, and a change to any one of them can break the others:

- **Data store**: `public/resources/` holds the canonical palettes — `country-config.json`, `city-config.json`, and one `palettes/<city-id>.json` per city.
- **Community contribution pipeline**: the upload view (`#/new`) turns a contributor's edits into a GitHub issue; the issue bot (`.github/workflows/issuebot.yml` + `package/issuebot/`) parses that issue, commits the data to a `bot-<issue-number>` branch, and opens a pull request for a human to merge.
- **Hosted JSON + npm package**: the built site serves the palette JSON under `/rmg-palette/resources/…`, and `package/` publishes `@railmapgen/rmg-palette-resources` (types, fetchers, theme updater) for other Rail Map Toolkit apps such as RMG.
- **Palette picker widget**: the `#/picker` route is an app clip embedded by other apps (for example the RMP import modal and the RMG Templates upload modal) to let users pick a line colour; it talks to its parent over a `BroadcastChannel`.

The browsing view (`#/`) is the public face: pick a country/region, expand a city, see each line's HEX/RGB/Pantone, or jump to editing that city.

## Repository map

- `public/resources/` — canonical data (see Data model). `*.compressed.json` and `history.json` in the same folder are generated at build time and gitignored; never edit or commit them.
- `src/` — the React + TypeScript app (Vite, Mantine, Redux Toolkit, HashRouter).
  - `src/components/palette-view/` — browsing view (`#/`).
  - `src/components/ticket-view/` + `src/components/modal/` — contribution/upload view (`#/new`) and its submit flow.
  - `src/components/picker-view/` — picker app clip (`#/picker`).
  - `src/redux/app/` — loaded city/country lists, selected country, recently used themes.
  - `src/redux/ticket/` — the contribution form state and its validation selectors.
  - `src/redux/init.ts` — startup wiring: draft-ticket persistence, `#/new?city=` deep link, picker recently-used sync.
  - `src/service/` — GitHub open-issues lookup and the Pantone colour lookup.
  - `src/i18n/` — UI translations (en, zh-Hans, zh-Hant, ja, ko, fr, es, ru).
  - `src/util/constants.ts` — the GitHub-issue contract constants, validation reasons, data-source ranking, analytics events, storage keys.
- `package/` — `@railmapgen/rmg-palette-resources`, a separate npm package with its own `package.json`, lockfile, and tests. The app depends on it as `file:package`; root `postinstall` installs its dependencies. This is not an npm-workspaces setup.
  - `package/src/types.ts` — `PaletteEntry`, `CityEntry`, `CountryEntry`, `Theme`, `MonoColour`.
  - `package/src/cached-fetch.ts` — `getPalette`, `getCityList`, `getCountryList` against the hosted JSON.
  - `package/src/updater.ts` — `updateTheme` / `isUpdateRequired` for refreshing a saved theme.
  - `package/src/compressor.ts` — tuple encoding of the city/country configs (wire format, see below).
  - `package/builder/prebuild.mts` — generates the compressed configs and `history.json` before the package build.
  - `package/issuebot/issuebot.mts` — the issue-body parser run by the bot workflow.
- `scripts/` — `build.sh` (app release build), `issuebot.sh` (bot commit/push), `prepublish.sh` (resources package release). These run in CI; do not run the release ones locally.
- `.github/workflows/` — `check.yml` (PR checks), `issuebot.yml` (contributions), `build.yml` (app build/release, manual dispatch), `publish.yml` (npm publish, manual dispatch, `main` only).
- `README.md` — data-format examples and the per-city colour reference table. Update the reference entry when adding a city from a known source; do not invent a source.
- `.github/copilot-instructions.md` — a pointer to this file for Copilot surfaces that do not read `AGENTS.md` directly. Keep repository guidance in this file only; do not duplicate it there.

## Data model and invariants

Types live in `package/src/types.ts`; `package/src/sanity.test.ts` is the data gate. The invariants that matter beyond the types:

- **IDs are a public contract.** A city `id` is also its palette filename (`palettes/<id>.json`, lowercase) and the first element of the `Theme` tuple (`[cityId, lineId, colour, fg]`) that consuming apps persist in saved work. A line `id` is the second element and is how `updateTheme` finds the line again. Renaming a city or line id silently orphans saved themes — treat ids as immutable once merged; add new entries instead of renaming.
- `other` / `other` is the reserved city/line id for a custom colour in the picker. `updateTheme` never refreshes it. Do not add a real city with id `other`.
- `colour` is a 6-digit HEX (`#RRGGBB`). `fg` is only `#000` or `#fff`; omit it for white (mandatory in effect when black). The ticket form always emits `fg`, so bot-written files may carry `"fg": "#fff"` explicitly — both forms are valid, do not churn files just to normalise this.
- `pantone` is optional; when present, `colour` is the HEX converted from that Pantone code. Keep the two in sync if either changes.
- Names are `Translation` objects keyed by language code. The contribution form requires `en`, `zh-Hans`, `zh-Hant`, plus the country's official languages, for country, city, and every line. The sanity test is weaker (valid language codes and string values only), so passing tests does not prove a hand-edited entry meets the contribution standard — follow the form's rule.
- Country `id` is ISO 3166-1 alpha-2; British subdivisions append the BS 6879 code (`GB` + 3 letters, e.g. `GBENG`). `languages` lists the official languages used for name validation and display. Every city's `country` must exist in `country-config.json`.
- The bot writes JSON with 4-space indent and a trailing newline, and sorts `city-config.json` / `country-config.json` by `id`. Match that in hand edits so bot and manual changes do not fight. (The README's "sorted by English name" is stale.)
- Line order inside a palette file is display order. Preserve it unless the change is about ordering; the ticket form's move up/down exists for this.
- Duplicate line ids within a city, a city without its palette file, or an unknown language code fail the sanity test. Run it for any data change (see Commands).
- Display names for HK/MO/TW are adjusted at runtime for users in Chinese timezones (`src/util/censor-utils.ts`, including the TW flag). The data files keep the canonical names; do not "fix" either side without understanding the other.

## Contribution pipeline (do not break the contract)

The flow is: ticket view → submit modal (validate → justify with a ranked data source and reference link → submit) → GitHub issue → issue bot → bot branch + PR → human merge. The app, the issue template, the workflow, and the bot parser are four ends of one contract:

- The submit modal (`src/components/modal/submit-modal-step-submit.tsx`) builds the issue body: data source, reference link, justification, then the exact preamble `**Do not edit lines below, they are meant for bots only!!!**` (`GITHUB_ISSUE_PREAMBLE`), then up to three `<details repo="rmg-palette" type="country|city|lines">` blocks whose text content is JSON (`getGitHubIssueDetailsBlock` in `src/util/constants.ts`).
- `issuebot.yml` triggers on issue opened/edited only when the body contains that preamble and does not contain `REPLACE ME`. Editing an issue re-runs the bot on the same `bot-<issue-number>` branch.
- `package/issuebot/issuebot.mts` parses the details blocks in order. Order matters: the `lines` block writes `palettes/<cityId>.json` using the city id captured from the preceding `city` block (lowercased). Reordering or renaming the block types breaks the bot.
- Bot semantics to know before "fixing" them: the `lines` file is overwritten wholesale, but `country`/`city` blocks are append-and-dedupe by id keeping the existing entry — so the bot adds new countries/cities but does **not** update an existing city/country name or country assignment. Those corrections need a manual edit.
- `scripts/issuebot.sh` commits as the issue author (`#<issue> <issue title>`) and the workflow opens the PR with a body saying it should fix the issue, plus the printed colour list. The `bot-` branch prefix and the `#<issue>` commit prefix are load-bearing for humans reviewing the queue; do not reuse them for manual work.
- The ticket view warns about already-open contribution issues via the GitHub API (`src/service/github-api-service.ts`, label `resources`, excluding `hold` / `need fixing` / still-`REPLACE ME` issues). Keep the label and template title (`Resources: New palettes of …`) stable, or this duplicate check and the bot queue both degrade.
- Changing any of: the preamble text, details attributes, issue template, labels, or block order requires updating the app, `.github/ISSUE_TEMPLATE/new-palettes-request.md`, `issuebot.yml`, and `issuebot.mts` together, and thinking about issues already open with the old format.

## Hosted resources and the npm package

- Consumers fetch from absolute same-origin paths hardcoded in `package/src/cached-fetch.ts` and `updater.ts`: `/rmg-palette/resources/palettes/<cityId>.json`, `city-config.compressed.json`, `country-config.compressed.json`, `history.json`. The Vite `base` is `/rmg-palette/`; changing the base or the resources path breaks every consuming app, not just this site.
- The compressed configs are a tuple wire format (`package/src/compressor.ts`): `en`/`zh-Hans`/`zh-Hant` are positional, other languages ride in a trailing object. `prebuild.mts` encodes, `cached-fetch.ts` decodes; change both sides together and treat the format as published — older deployed consumers may still read it.
- `history.json` maps city id → last-commit timestamp of its palette file, generated by `prebuild.mts` from `git log`. That is why palette changes only become visible to `updateTheme` after they are committed and the site is rebuilt, and why the release build checks out with full history (`fetch-depth: 0`). `isUpdateRequired` adds a half-day buffer; `updateTheme` returns the old theme on any failure unless `throwError` is set, and never updates `other`.
- `cachedFetch` caches by URL for the life of the page with no invalidation. A palette updated mid-session is not re-fetched; do not add code that assumes fresh data after the first load.
- The app imports the package by name (`@railmapgen/rmg-palette-resources`), which resolves to `package/dist` — so on a fresh clone the package must be built before the app dev server or build can resolve it (`npm run build:resources`). One component imports types via a relative `../../../package/src` path; prefer the package name in new code.
- App version and resources-package version are independent. Both are bumped by CI scripts (`scripts/build.sh`, `scripts/prepublish.sh`), never by hand. `info.json` in the repo root is a DEV placeholder (`9.9.9`); the runtime supplies the real environment/version.
- `publish.yml` is a release action, not a check: it bumps and pushes the package version, publishes to npm via OIDC, then triggers a PRD app build. Only dispatch it when explicitly asked to publish.

## App architecture notes

- Startup (`src/index.tsx`): `rmgRuntime.ready()` → `initStore` → render → load city/country lists → `initPickerState`. Theme, language, storage, and app-opening go through `@railmapgen/rmg-runtime`; UI primitives come from `@railmapgen/mantine-components`. Follow those patterns instead of adding parallel mechanisms.
- Routing is hash-based with three lazy routes: `/` (browse), `/new` (upload), `/picker` (app clip, `RMWindow isAppClip`). The upload view is also registered as a separate shell app (`rmg-palette-upload`); the edit button opens it with hash `/new?city=<id>`, and `init.ts` populates the ticket from that city, then clears the query from the URL and app metadata.
- Redux has two slices, `app` and `ticket`. Ticket edits are auto-saved as a draft (`draftTicket` storage key) via listener middleware and offered for restore on the upload view; reset/submit clear it. Keep new ticket fields inside the slice so drafting keeps working.
- Picker protocol (`src/components/picker-view/picker-view.tsx`): query params `parentId` and `parentComponent`; `BroadcastChannel` named `rmg-palette-bridge--<parentId>`. The picker posts `LOADED`, the parent posts `OPEN` with the current `Theme`, the picker replies `SELECT` with the chosen `Theme` or `CLOSE`. Each `OPEN` gets a fresh `sessionId` that resets the modal to the incoming theme — the parent may reopen the same clip repeatedly. This protocol is a contract with the embedding apps; do not rename events, the channel prefix, or the query params unilaterally.
- In the picker, touching the custom colour/Pantone/foreground inputs switches the theme to `other`/`other`. Recently used themes (max 10, deduped by city+line, or by full tuple for `other`) persist via runtime storage and sync across instances; on load they are refreshed through `updateTheme`.
- Pantone lookup (`src/service/pantone-service.ts`) is client-side against a local dataset (`src/service/pantone-data.json`, lazy-loaded chunk), generated by `scripts/generate-pantone-data.mjs` from Pantoner (MIT, Solid Coated/Uncoated) and pedroduke/pantone-tcx (ISC, TCX). Conversion is not unique, so the generator overrides/seeds it with `pantone` → `colour` pairs already in `public/resources/palettes/` (official conversion, e.g. Guangzhou) — never hand-edit the JSON, regenerate it. Input is normalised (`355-c` → `355 C`, `cool-gray-9-c` → `COOL GRAY 9 C` with dashes as spaces per official names, bare `13-0647` → `13-0647 TCX` keeping the TCX dash) and the normalised code is what gets stored. The input is gated by a readiness check (`PantoneChecker` / `pantoneReady`), which preloads the dataset. The previous licensed GraphQL endpoint's embedded key expired (#2547); do not reintroduce an external endpoint or key.
- UI text goes through `useTranslation` with English keys; add new keys to all eight locale files in `src/i18n/translations/`. City/line names are data, not UI text — they come from the `Translation` objects and `useTranslatedName`, which also surfaces official-language names.

## Commands

Node 24 in CI; the package scripts rely on `node --experimental-transform-types`, so use a current Node locally too.

- `npm install` — installs app dependencies and, via `postinstall`, `package/` dependencies.
- `npm run build:resources` — build the resources package (also regenerates the compressed configs and `history.json`). Needed after data or `package/` changes, and once on a fresh clone before running the app.
- `npm run dev` — Vite dev server; the app is at `http://localhost:5173/rmg-palette/` (note the base path). Routes are hash routes: `#/`, `#/new`, `#/picker`.
- `npm run lint` — Biome check (format, lint, and assist) over `src/` and `package/`, using the same rules as RMG. `npm run lint:fix` to autofix.
- `npm test` — app tests (Vitest + coverage). It excludes `package/`; run package tests separately.
- `npx vitest run src/path/to/file.test.tsx` — a focused app test.
- `cd package && npm test` — resources tests, including the data sanity checks. Run this for any `public/resources/` change.
- `npm run build` — `tsc` + Vite production build of the app.
- `npm run preview` — serve the production build locally.

CI order in `check.yml` is: package install/test/build, then app install/lint/test. Mirror it when validating a change that spans data, package, and app. For UI changes, also open the affected route: browse (select a country, expand a city), upload (edit a city, walk the submit modal to the final step and inspect the generated issue body — do not actually open an issue unless asked), or picker (needs a parent harness posting `OPEN` on the bridge channel; at minimum verify it loads and posts `LOADED`).

## Git and release conventions

- Issue branches: `#<issue-number>-<short-kebab-case-description>`. Commit subjects start with `#<issue-number>` and a concise imperative summary. Bot branches (`bot-<issue-number>`) and release commits (`rmg-palette-<version> release`, `rmg-palette-resources-<version> release`) are generated by automation — do not imitate them manually.
- Do not bump `version` in either `package.json` by hand; the build/publish scripts own versioning and tagging.
- Preview deployment: only when asked, dispatch `.github/workflows/build.yml` on the pushed branch with `auto_deploy=UAT` and `bump_version=patch`. Never select `PRD` for a preview. Report the run link and do not wait for the result. Non-`main` builds get a hashed version and are not tagged; `main` builds bump, tag, and push.
- Production deployment and npm publishing are maintainer actions (`build.yml` with `PRD`, `publish.yml`). Do not trigger them unless explicitly asked.
