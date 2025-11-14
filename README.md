# Context Compass 0.2

Context Compass is a Chrome MV3 extension plus reusable TypeScript engine that keeps track of your current "soil" (context) while browsing. It captures DOM signals, produces explainable summaries, scores viewpoints with adjustable weights, and renders a HUD so you can course-correct in real time.

## Monorepo layout

```
context-compass/
├─ apps/extension/            # MV3 Chrome extension (HUD + popup + options)
│  ├─ src/content/            # DOM capture + Shadow DOM HUD
│  ├─ src/adapters/           # Browser/storage adapters (Dexie, messaging)
│  ├─ src/workers/            # WebWorker bridge to the core engine
│  ├─ src/background/         # Service worker orchestrating storage + messaging
│  ├─ src/popup/              # React dashboard (compass + Top3 cards)
│  ├─ src/options/            # Preferences page (goal/pref/mode/energy)
│  └─ manifest.json           # MV3 manifest (copied into dist on build)
├─ packages/engine/           # Pure TS context engine (tests + contracts)
│  ├─ summary/                # fiveBullets/TextRank/YAKE heuristics
│  ├─ detectors/              # Diversity/Evidence/Emotion metrics
│  ├─ scoring/                # Rank + breakdown computations
│  └─ position/               # Diversity/Evidence/Emotion/Recency vector
├─ packages/llm-port/         # Placeholder port for future LLM adapters
├─ pnpm-workspace.yaml        # Workspaces (npm / pnpm compatible)
└─ README.md
```

## Getting started

```bash
cd context-compass
npm install           # installs workspaces (engine + extension)
npm test              # runs vitest suite inside packages/engine
npm run build         # builds engine + extension, copies manifest/icons/hud.css
```

To load the extension:

1. Run `npm run build` (dist artifacts land in `apps/extension/dist`).
2. Open `chrome://extensions`, enable Developer Mode, click “Load unpacked”, and select `apps/extension/dist`.
3. Browse a few news/blog pages; the HUD appears in the bottom-right corner and the popup/action updates automatically.

## Engine contracts

`packages/engine/src/contracts.ts` defines the only boundary between UI/adapters and the core. The engine exposes:

- `summarize(PageFacts) → five bullets (Who/What/Evidence/Risk/Counter)`
- `structure(PageFacts) → {entities, events, task}` snapshots for reuse
- `detect(PageFacts, history) → badges` (bias/evidence/emotion)
- `position(PageFacts, history) → diversity/evidence/emotion/recency vector + topic/stance)
- `rank(cands, view, prefs) → Card[]` with score breakdowns and reasons for "Why this?"/"Why not?"

Everything is deterministic and pure, so it can run under WebWorker, Node, or any future runtime.

## HUD + UI behavior

- **HUD:** Shadow DOM widget pinned at bottom-right (32×32 indicator). Hover/click opens a mini panel with six meters, triggered badges, Top3 cards (目的/反証/証拠 tabs) and "Why this?" breakdowns plus "Why not?" explanations. Snooze pauses the HUD for 15 minutes via `chrome.storage.local` TTL.
- **Popup:** React dashboard mirrors the compass, badges, Top3 cards, and most recent structure snapshot.
- **Options:** Update goal/pref tags, mode (explore/compare/decide), and mental energy (low/mid/high). Changes immediately re-weight the engine via the background worker + Dexie cache.

## Storage + worker pipeline

1. `content/index.ts` extracts DOM/PageFacts (title/h1/text/date/link density/citations/numbers/UI pattern flags) and dwell/scroll metrics, then sends a single `PAGE_CAPTURED` payload per navigation.
2. The background service worker forwards facts to `workers/engine.worker.ts`, which instantiates `@context-compass/engine` and returns summaries, structures, badges, and position vectors.
3. Results are saved in Dexie (`short_context`, `long_context`, `structures`). Items with ≥3 revisits auto-promote to `long_context`.
4. The background queries Dexie + the engine worker to keep a tri-view ranking (purpose/counter/evidence) and broadcasts HUD updates to all tabs.
5. The HUD + popup subscribe via `REQUEST_HUD_STATE` and `HUD_UPDATE` messages; snooze + prefs changes travel back through the same channel.

## Tests

`packages/engine` ships Vitest suites that cover:

- Detector thresholds (`diversityScore`, `evidenceScore`, `emotionScore`)
- Position vector normalization
- Rank behavior (view-specific weighting + diversity boost)

Run them with `npm test` from the repo root.

## Acceptance checklist

- HUD appears on every page; indicator colors reflect badges/position.
- Hover panel shows six meters, dynamic badges, Top3 tri-view cards with score breakdowns and "Why not?" text.
- Options updates propagate instantly (weights + HUD energy copy change).
- IndexedDB stores `short_context`/`long_context`/`structures` and restores from seed data when offline.
- No external network calls; everything runs locally.
- Engine is isolated in `packages/engine` and covered by tests.
