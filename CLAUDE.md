# Israeli-Whist (multi-game card app)

Vite + React 19 + TypeScript card-game suite. Seventeen game modes share a common
lobby/scoring/multiplayer infrastructure: WhistAchim, Yaniv, Quartets,
Solitaire, Shithead, Israeli Rummy (Rummikub-style), Backgammon, Checkers,
Mahjong Solitaire (solo tile matching), Word Wonders (solo word crossword),
Gem Blocks (solo 9x9 block puzzle), Pips (solo domino-fitting puzzle),
Strands (solo themed word search), Wordle (solo five-letter guessing),
Woodoku (solo block puzzle), Escape Room (solo timed puzzle stages), and
Party Games (Sketch Bluff, Quick Wits, Odd One Out: a TV host screen plus
phones, see below).
Woodoku and Escape Room are currently hidden from the menu.
Multiplayer is built on Firebase Realtime DB; bots run client-side.
PWA via vite-plugin-pwa.

## Layout

| Path | What lives here |
|---|---|
| `src/games/<game>/` | Per-game engine, components, AI, hooks. Each game owns its own reducer + types. |
| `src/games/registry.ts` | Game registry consumed by `MainMenu`. |
| `src/components/` | Cross-game UI: `lobby/`, `bidding/`, `cards/`, `exchange/`, `layout/`, `scoring/`, `common/`. |
| `src/multiplayer/` | Firebase room manager + game-state sync. |
| `src/i18n/` | Custom English/Hebrew translations + LanguageContext. |
| `tests/` | Playwright e2e (no unit-test runner configured). |
| `scripts/` | Standalone Node test scripts (run via `esbuild --bundle ... | node`). |
| `.claude/skills/` | Project-scoped skills (`irummy-layout-test`, `irummy-ux-review`). |
| `.claude/plans/` | One-off implementation plans (kept for history). |

## Conventions

- **TypeScript strict** — no `any`, prefer functional patterns, descriptive names, explicit error handling.
- **Reducer-per-game** — each game has its own pure reducer (e.g. `israeli-rummy/engine/game-reducer.ts`); UI dispatches actions, never mutates state directly.
- **i18n required for new strings** — every user-visible string goes through `useTranslation().t('group.key')`. Both `en` and `he` entries must exist in `src/i18n/translations.ts`.
- **localStorage saves** — each game persists to its own key (e.g. `israeli-rummy-saved-game`, `whist_session`). On mount the screen restores from this if present.
- **Pointer events for DnD** — Israeli Rummy uses raw `pointerdown/move/up`, NOT HTML5 drag. Tests must dispatch via `page.mouse.*`.
- **CSS custom props for sizing** — meld tile sizing is driven by `--meld-card-w/-h/-font` set from JS tier constants; CSS reads them. Don't hardcode tile sizes in CSS unless inside a media query.

## Israeli Rummy specifics

The biggest game and where most bugs surface.

### Three-tier meld sizing

`pickMeldTier(totalTableTiles)` in `src/games/israeli-rummy/components/IsraeliRummyGameTable.tsx` selects one of three preset tile sizes for the **meld area** based on total table tile count:

| Tier | Range | Tile size (W×H) |
|---|---|---|
| LARGE | ≤ 20 tiles | 38×54 |
| MEDIUM | 21–50 tiles | 28×40 |
| SMALL | ≥ 51 tiles | 22×32 |

Thresholds lowered from 35/70 → 20/50 on 2026-04-23: at the old values, tall meld cards clipped at the top of the block (rank number visible but tile body cut off) once the table filled up but still below 35 tiles. Don't raise these without re-testing the clipping regression.

During rearrange the tier is frozen at `START_REARRANGE` (`frozenMeldStyle`) and **held until commit/revert** — the renderer no longer downgrades mid-rearrange. Player feedback (2026-05-02): the old downgrade reflowed every meld simultaneously and the player lost track of the set they were assembling. The grid also switches to `justify-content: flex-start` (via `.irummy-melds-stable-rows`) during rearrange/drag so growing one meld doesn't re-center every other meld on its row. Trade-off: a player who adds many tiles in one rearrange may see the meld area overflow (it is `overflow: hidden`); after commit the tier recomputes and the board adjusts. Don't reintroduce a mid-rearrange downgrade without first checking with the player.

The `+ New Set` builder shares the same tier (consumes the same CSS custom props). The hand rack uses an independent `--hand-card-w/-h` (44×62 default, 40×56 on phones).

### Orientation: portrait, melds wrap into multiple rows

Israeli Rummy runs in **portrait** on every viewport (PWA manifest `orientation: 'portrait'`). To fit many melds without vertical scrolling we rely on two things:

1. **Three-tier tile sizing** (`pickMeldTier`, see above) — tiles automatically shrink as the table fills so more fit per row.
2. **Melds grid wraps side-by-side** — `.irummy-melds-grid` uses `display: flex; flex-wrap: wrap; justify-content: center; align-content: flex-start`, so melds flow across and wrap naturally into multiple rows.

On narrow phones (`@media (max-width: 699px)`) we reclaim the side padding that used to be reserved for vertical left/right opponent chips: chips switch to a compact horizontal single-line layout anchored at `top: 44px` under the top bar (`flex-direction: row`, `max-width: 44vw`), and `.irummy-melds-area` drops its padding from `clamp(76px, 20vw, 100px)` to `32px 8px 4px` (top padding reserves space for the chip row). That gives the meld grid the full viewport width for wrapping — the "stacked" portrait layout we had before is gone.

We do NOT force landscape anywhere — no `RotateDeviceOverlay`, no `screen.orientation.lock(...)`, no landscape-specific `@media` block.

### New-set builder ("+ New Set" frame)

Lives at the top of the meld area (`order: -1` so it never reflows existing melds). Holds tiles dropped from the hand or from a meld during rearrange. On Done, if the builder has ≥ 3 tiles forming a valid meld, it's folded into `workingMelds`.

**Critical invariant**: `isValidMeld` for runs is **positional** — `cards[i]` must equal `base + i`. The builder array stays in insertion order for stable drag-source identification, but VALIDATION must always run against `sortMeldCards(builder)`. If you skip the sort, a builder displayed as `[11♥, joker, 13♥]` but stored as `[11♥, 13♥, joker]` will reject as invalid (false-negative). See `handleCommit` and `firstMeldProgress` for the canonical pattern.

### First meld (and the two-deck collision pitfall)

A player who hasn't met the first meld must place ≥ 30 points entirely from hand (no rearranging table melds). Builder tiles count toward `firstMeldProgress` once the builder forms a valid meld.

**Critical**: identify "new" melds by **ID**, not by card values. Israeli Rummy uses two decks, so a tile placed from hand can share its `(suit, rank)` with a tile already on the table (e.g. existing `[5♥, 5♣, 5♠]` + new run `[3♥, 4♥, 5♥]` — both contain a `5♥`). The earlier value-based "find melds containing newly-placed cards" classifier misidentified the unchanged existing meld as "new" and then failed it for "rearranging from the table", producing a false `firstMeldNoRearrange` error.

The current pattern (in both `game-reducer.ts` `COMMIT_MELDS` and `IsraeliRummyGameTable.tsx` `handleCommit`):

1. Verify each snapshot meld is preserved (multiset comparison of cards, not just length).
2. Identify new melds by `id not in snapshotMeldIds`.
3. Run `meetsFirstMeldRequirement` on those new melds.

Once snapshot melds are preserved AND total cards are conserved, by construction any new meld must be entirely from the hand — no separate "all from hand" check is needed (and the previous implementation of that check was the bug).

### AI joker / tile identity (also a two-deck pitfall)

In the bot's table-rearrangement code (`ai-player.ts` `tryTableRearrangement`),
when a tile is taken from the table and re-placed in a new meld with hand
tiles, the bot must identify the table tile by **object reference (`===`)**,
not by `cardKey`. Two jokers of the same colour share the same cardKey, as do
duplicate same-suit/rank tiles in the second deck — a cardKey-based
"this came from the table" filter mis-assigns ownership and the resulting
proposal violates card conservation, which `selfValidateCommit` then catches
as an invalid commit and silently reverts. Symptom: bot's hand grows
unbounded turn after turn because every rearrange aborts.

The fix: place the table tile **first** in the trial hand passed to
`findPossibleMelds` (so its construction picks that tile preferentially), then
filter the candidate melds with `m.includes(tableTile)` and compute consumed
hand cards as `meld.filter(c => c !== tableTile)`. Regression: `scripts/test-bot-2deck-joker.mts`.

Also in this area: when the bot's hand is large (`≥ STUCK_HAND_THRESHOLD = 16`), the AI's mistake-rate is forced to 0 — a player who has fallen behind doesn't randomly skip plays. And `MAX_MELDS_TO_CONSIDER` scales with hand size (40 + 2/card, capped at 120) so a 30-tile hand isn't artificially capped to 30 candidate melds.

If `selfValidateCommit` fails after the speculative pipeline runs, `computeRearrangement` falls back to a pure layoff sweep (`layoffOnlyFallback`) from the original snapshot. This guarantees that a bot with even one valid layoff can always make legal progress, even if a Step-1 strategy bug corrupts the working state.

## Common workflows

### Run the dev preview
```bash
npx vite --port 5175
```
Or use the `whist-dev` server in `.claude/launch.json` via `mcp__Claude_Preview__preview_start({ name: 'whist-dev' })`.

### Build & deploy
```bash
npm run build       # tsc -b && vite build → dist/
firebase deploy     # manual deploy to Firebase Hosting (project whist---elyakim)
```

CI/CD: every push to `master` on GitHub auto-deploys via `.github/workflows/deploy.yml`.
Requires `FIREBASE_SERVICE_ACCOUNT` secret in GitHub repo settings.
GitHub: https://github.com/oferelyakim/israeli-whist
Live: https://whist---elyakim.web.app

**`firebaseToolsVersion` in `deploy.yml` is pinned on purpose.** The action
defaults to `latest`, which means the deploy CLI can change without anything in
this repo changing. On 2026-11-01 it did: 15.30.2 had deployed v1.5.0 fine days
earlier, 15.34.2 started probing the Service Usage API to check whether Hosting
is enabled, and the deploy service account does not hold
`serviceusage.services.get` — so v1.6.0 failed with a 403 while the build was
green. The Hosting permissions themselves were fine; the CLI's own debug log
shows `firebase.projects.get` and `firebasehosting.sites.update` both coming
back granted, and only the serviceusage call returning 403.

Don't "fix" a failing deploy by bumping that pin. To move off it, first grant
the service account `roles/serviceusage.serviceUsageConsumer` on the
`whist---elyakim` project, then unpin.

**When a deploy fails but the build passed**, suspect the deploy step's
environment rather than the code: compare the `CLI Version:` line in the failing
run's log against the last green one. The workflow also has a
`workflow_dispatch` trigger, so a deploy can be retried from the Actions tab
without inventing a commit. Note the GitHub integration Claude uses here cannot
re-run workflows (403 `Resource not accessible by integration`), so a retry has
to come from you or from a push.

**Firebase config** (`src/multiplayer/firebase-config.ts`): the production Firebase credentials are hardcoded as `PROD_CONFIG` fallbacks in `getFirebaseConfig()`. `.env` env-vars override them for local dev but are NOT required for the build — the deployed app always has a working config. Firebase client config is intentionally public; security is enforced by Realtime Database rules (`auth != null`), not by hiding these values.

**Multiplayer gate in MainMenu** (`src/components/lobby/MainMenu.tsx`): `checkFirebaseConfigured()` delegates to `isFirebaseConfigured()` from `firebase-config.ts` — do NOT revert it to a raw `import.meta.env` check. A raw env check misses the `PROD_CONFIG` fallbacks and hides the Create Room / Join Room buttons in every deployed build (the bug that existed before v1.1.4).

**Version check on load** (`src/hooks/useVersionCheck.ts` + `src/components/common/UpdateBanner.tsx`): the Vite build emits `dist/version.json` (via the `emit-version-json` plugin in `vite.config.ts`) containing the current package version. On app load, `useVersionCheck` fetches `/version.json` with `cache: 'no-store'` (bypasses the service worker — `.json` is excluded from the SW glob patterns) and compares against `__APP_VERSION__` (injected at build time via `define`). A mismatch shows a green "New version available / Update" banner that calls `window.location.reload()`. **Always bump `package.json` version with every code change** — that's what triggers the banner on the user's device.

**Version convention**: bump `package.json` with every code change (patch for fixes, minor for features). Current: see `package.json`.

### Run e2e
```bash
npm run test:e2e            # full suite, Chromium
npm run test:e2e:ui         # interactive
npm run test:e2e:report     # last HTML report
```
The Israeli Rummy harness lives in `tests/irummy-layout.spec.ts` with helpers in `tests/helpers/irummy.ts`. Several drag-flow tests are flaky on Windows due to pointer-event timing — re-run before declaring a regression.

### Run reducer regression test (first-meld bug)

There's no Vitest in this project. The first-meld two-deck-collision regression test lives at `scripts/test-first-meld.mts` and is bundled with esbuild before running:

```bash
./node_modules/.bin/esbuild --bundle scripts/test-first-meld.mts \
  --platform=node --format=esm --outfile=/tmp/test-bundle.mjs \
  --log-level=warning && node /tmp/test-bundle.mjs
```

It exercises the `israeliRummyReducer` directly with the exact failing scenario (existing `[5♥,5♣,5♠]`, new run `[3♥,4♥,5♥]`, new set `[10♣,10♥,10♠]`) plus a negative case (still rejects rearranging an existing meld during first turn). Add new cases to this file when you touch the first-meld validation.

### Lint
```bash
npm run lint
```
There's a backlog of pre-existing `no-explicit-any` errors in `src/multiplayer/*` and `src/games/yaniv/components/YanivGameTable.tsx`. Fix only what you touch.

## Backgammon, Checkers, Woodoku (added 2026-05-16)

Three new games added to the registry. Key facts:

- **Backgammon** (`src/games/backgammon/`): white moves index 23→0, black moves index 0→23. Bar entry = white uses `24 - pip`, black uses `pip - 1`. Bear-off target is `-1`. Dice doubles give 4 dice. AI has 3 difficulty levels (Low=DFS 400 nodes + heuristic fallback, Medium=DFS 2000 nodes + categorical move ordering, Hard=DFS 5000 nodes + 1-ply eval-based move ordering). localStorage keys: `backgammon-saved-game` (game state), `backgammon-settings` (player prefs). Multiplayer hook follows `useYanivMultiplayer` pattern.

**Backgammon board initial setup (standard):**
- idx 0 = 2 black (pt 1), idx 5 = 5 white (pt 6), idx 7 = 3 white (pt 8), idx 11 = 5 black (pt 12)
- idx 12 = 5 white (pt 13), idx 16 = 3 black (pt 17), idx 18 = 5 black (pt 19), idx 23 = 2 white (pt 24)

**Backgammon settings** (`BackgammonSettings` + `BG_DEFAULTS` in `types.ts`): `playerColor` (white|black), `homeRight` (bool), `difficulty` (1|2|3), `showMoveHints` (bool). Gear ⚙ button in `BackgammonScreen.tsx` opens a settings modal that persists to `backgammon-settings` in localStorage. Direction is implemented via `topIndices`/`bottomIndices` array reversal in `BackgammonTable.tsx`. `displayNum = pointIdx + 1` for all points (do NOT use `12 - pointIdx` or `pointIdx + 13`). **Triangle colors**: both halves use `pointIdx % 2 === 0` for `isLight` — same formula gives opposite colors on facing triangles because bottom_idx + top_idx always = 23 (different parities). Do NOT revert to `isBottom ? ===0 : ===1` which mirrors instead of alternates.
- **Checkers** (`src/games/checkers/`): standard 8×8 American rules. Board[row][col], dark squares = (row+col)%2===1. Red moves first (seat 0 = red). Forced captures enforced via `forcedPieces`. Multi-jump via `jumpingPiece`. AI is minimax with alpha-beta; depth 2 (Easy) / 4 (Medium) / 7 (Hard). Hard uses quiescence search (QUIESCENCE_DEPTH=4 extra plies of captures at leaf nodes to prevent the horizon effect) plus a richer evaluation: king ×1.8, tempo bonus (pieces 1-2 rows from promotion), back-row anchor, center control, mobility (legal-move count difference), piece safety (hanging-piece penalty). `CheckersSettings.difficulty` (1|2|3), saved to `checkers-settings` localStorage. Gear ⚙ button in `CheckersScreen.tsx` opens settings modal. Multiplayer hook follows the same pattern.
- **Woodoku** (`src/games/woodoku/`): 9×9 grid, 3 offered pieces at a time. **Currently hidden from the menu** (entry removed from `GAME_REGISTRY` in `registry.ts`) — work in progress, will be restored later. Code is intact under `src/games/woodoku/`.

The pip count display in `BackgammonTable.tsx` uses `t('backgammon.pips', { n: pipCount })` — the `{n}` template must be passed.

**Backgammon UI invariants (learned from bugs):**
- `CheckerStack` buttons must call `e.stopPropagation()` before their `onClick`. Without it, the click bubbles to the parent `BoardPoint` div and fires `handleClick` twice — React's functional updater chains the two `setSelectedFrom` calls as `null→from→null`, toggling the selection back to nothing so checkers can never be moved.
- `legalMoves` in both backgammon hooks must be **empty when `selectedFrom` is null**. If all legal targets are surfaced before a checker is selected, tapping any destination square (including squares that have your own checker) routes through `onMoveChecker` (which no-ops silently) instead of `onSelectChecker`.
- `allLegalSources` (distinct source squares) is exposed from both hooks for move hint highlighting. Highlights render when `showMoveHints=true` and `selectedFrom === null`, via the `bg-point--hinted` CSS class + pulse animation.

**Backgammon combined-dice moves (added 2026-05-16):**
- `getLegalMoves` returns `BgMove[]` (type exported from `types.ts`). Each entry has `{ from, to, via? }`. When `via` is set, the move uses both dice on one checker and skips the intermediate point automatically.
- `COMBINED_MOVE { from, via, to }` action in `BackgammonAction` — reducer applies it as two sequential `applyMoveChecker` calls in one tick, so the turn never ends prematurely mid-move.
- Both hooks detect `move.via` in `moveChecker` and dispatch `COMBINED_MOVE` instead of `MOVE_CHECKER`.
- Combined moves are generated for non-doubles and doubles (2-die combinations only). Intermediate must not be blocked; bear-off cannot be the intermediate point.
- AI also uses `COMBINED_MOVE` for first-move dispatch when the DFS picks a combined sequence.

**Backgammon undo (added 2026-05-17):**
- `useBackgammonGame` maintains a `historyRef: BackgammonGameState[]` snapshot stack. Every human `dispatch` call (roll, move, combined move) pushes the pre-action state before applying it. AI actions never push — undo always lands on a human-controlled state.
- `undo()` pops the last snapshot, cancels any pending AI timer, restores state + saves to localStorage.
- `canUndo: boolean` (reactive via `useState`) drives the button's disabled state.
- History is cleared on `newGame`.
- `BackgammonTable` has optional props `onUndo` and `canUndo`; the undo button is rendered only when `onUndo` is provided (single-player only; multiplayer screen omits it).
- i18n keys: `backgammon.undo` (en: "Undo", he: "בטל").

**Backgammon AI (improved 2026-05-16):**
- Phase detection via `isRunningGame(state)` — checks for no cross-contact and no bar checkers. Switches evaluator accordingly.
- **Race evaluator**: pip lead ×1.0, crossover advantage ×0.5, bearing-off progress ×2.0, stacked-high-point penalty.
- **Contact evaluator**: pip ×0.4, blot exposure (directional shot count, 1.5/attacker direct, 0.5 indirect), made-point bonuses (×2 + golden 5pt bonus +4), exponential prime scoring (5-prime→+15, 6-prime→+25), anchor values in opponent home (golden anchor=+5), opponent-blot/bar bonuses, home-board strength, opponent prime penalty.
- **Low (difficulty 1)**: full-turn DFS capped at 400 nodes + per-move heuristic fallback.
- **Medium (difficulty 2)**: full-turn DFS capped at 2000 nodes + categorical first-move ordering (hits > point-making > pip movers).
- **Hard (difficulty 3)**: full-turn DFS capped at 5000 nodes + 1-ply evaluation-based first-move ordering (each candidate first-move is evaluated via `evaluatePosition` before the DFS explores it, spending budget on the most promising lines first).

## Escape Room (added 2026-05-18)

Solo timed puzzle game at `src/games/escape-room/`. Designed as an **extractable module** — it imports only from itself + `src/i18n/` + the registry/types files, so the whole folder can be lifted into a standalone app later with minimal surgery.

### Architecture

- **Archetype contract** (`archetypes/types.ts`): every puzzle type implements `PuzzleArchetype<S, I>` with pure `init(params)`, `validate(state, input)`, `hint(state, idx)`, `serialize/restore`, and a React `Component`. State is always JSON-safe so round state persists through localStorage.
- **Round runner FSM** (`engine/round-runner.ts`): pure reducer with phases `IDLE → RUNNING ⇄ STAGE_SOLVED → ROUND_COMPLETE` plus `PAUSED`/`ABANDONED`. Timer ticks (`TICK` action) only fire while `RUNNING`.
- **Manifests** (`manifest/rounds.ts`): TS data, NOT JSON — `tsconfig.app.json` does not enable `resolveJsonModule`. `validateManifest()` runs at startup and refuses to start a round with an unknown archetype or unsupported difficulty.
- **Seeded RNG** (`engine/seed.ts`): mulberry32. **Never call `Math.random()` inside an archetype** — all randomness must derive from `params.seed`. Retry-with-reseed in `RESTART_ROUND` calls `nextSeed(baseSeed, attemptNumber)` so the same archetype shows in the same slot but the puzzle regenerates.
- **Save/restore**: `escape-room-saved-game` in localStorage. On rehydrate the round always lands in `PAUSED` so the player explicitly resumes (avoids stale-timer surprise).

### MVP scope (current)

- **Four archetypes**, all text-only and seedable: `multi-clue-padlock` (3/4/5-digit code, constraint-solved clues), `anagram` (themed word lists), `number-sequence` (find next term: arithmetic / geometric / fibonacci / quadratic / alternating), `caesar-cipher` (decode shifted word/phrase; easy reveals shift, hard hides it).
- The round is **7 stages**, one of each archetype at easy then escalating to medium for repeats — see `manifest/rounds.ts` for the canonical curve.
- Solo only; `EscapeRoomMultiplayerScreen.tsx` is a stub mirroring `SolitaireMultiplayerScreen`. Co-op/race can be added later via the same Firebase plumbing other games use.
- Text-only visuals (CSS/SVG primitives). Asset-heavy archetypes deferred until the loop is proven.

### Padlock invariant: every clue set must uniquely determine the code

`multi-clue-padlock` is NOT a "pick N random true clues" puzzle — that was the first cut and it produced unsolvable boards (you could only narrow to 1-2 digits). The current generator (`archetype.ts`):

1. Generates a random code.
2. Builds a pool of typed `Constraint` objects that are all true for that code (sum, product, per-position parity/digit/range, all-different, all-same, contains/no digit, position-to-position comparisons, abs-diff, count-of).
3. **Greedy uniqueness solver**: repeatedly picks the constraint that shrinks the candidate codes (all of `[0-9]^N`) the most until exactly one remains.
4. **Redundancy pass**: tries removing each chosen clue, keeps it only if removal breaks uniqueness.

The result is the **minimum sufficient** clue set — every clue is load-bearing. Clue counts in practice: 2-3 (easy/3-digit), 2-4 (medium/4-digit), 3-5 (hard/5-digit). Stage-init cost is ~60 ms even for hard puzzles (100k candidate codes) — acceptable as a one-time cost when entering a stage.

**Regression test:** `scripts/test-padlock-uniqueness.mts` runs 120 trials across all 3 difficulties and brute-force-verifies the puzzle has exactly one solution. Run it any time the constraint pool or solver is touched:
```
./node_modules/.bin/esbuild --bundle scripts/test-padlock-uniqueness.mts --platform=node --format=esm --outfile=/tmp/test-padlock.mjs --log-level=warning && node /tmp/test-padlock.mjs
```

**Don't** revert to a random-pick-from-pool generator without first updating the regression test target — underdetermined clues are the most player-frustrating bug class in this archetype.

## Mahjong Solitaire (added 2026-09-17)

Solo tile-matching game at `src/games/mahjong/`. Remove matching pairs of *free*
tiles until the board is empty. Solo only; the multiplayer screen is a stub.

### Board geometry is in HALF-tile units

A tile at `{ layer, x, y }` occupies `[x, x+2) x [y, y+2)`. Half-unit offsets let
a layout stagger rows — the classic Turtle's left ear and two-tile tail sit on a
half row (`y = 7`) between the two middle rows. Derived once per layout in
`engine/board.ts` `getTopology()`:

- **covered** — a slot on `layer + 1` whose x *and* y spans overlap (`|d| < 2`).
- **left / right neighbour** — same layer, `x` differs by exactly 2, y spans overlap.
- **free** = nothing covers it AND at least one of left/right is clear.

### Every deal is guaranteed solvable (don't replace this with a shuffle)

`engine/deal.ts` does NOT shuffle tiles onto slots. It assigns *pairs* forward:
at each step it computes the slots that are free **given that everything still
unassigned is occupied**, drops one matching pair onto two of them, and removes
them from the remaining set. Step 1's occupancy is the opening position and each
later step's occupancy is exactly the position after the previous pair comes off,
so the assignment order *is* a winning line. `generateSolvableDeal` returns that
line alongside the tiles.

`SHUFFLE` reuses the same routine over the slots still occupied
(`reshuffleRemaining`), so a shuffle also hands back a solvable position rather
than merely an unstuck one. Removal is always by matching pair, so every
`matchKey` keeps an even count and `regroupIntoPairs` can always re-pair.

A random-assignment generator would deal boards that cannot be finished — the
worst bug class in this game. Don't swap it in.

**Regression test:** `scripts/test-mahjong-solvable.mts` replays each dealer's own
line through the REAL reducer (`TAP_TILE` actions) for every layout, so a bug in
the topology, the match rule, or the reducer fails there instead of stranding a
player mid-board.
```
./node_modules/.bin/esbuild --bundle scripts/test-mahjong-solvable.mts \
  --platform=node --format=esm --outfile=/tmp/test-mahjong.mjs \
  --log-level=warning && node /tmp/test-mahjong.mjs
```

### Layouts

`engine/layouts.ts` ships four, each exactly 144 slots (`validateLayouts()` runs
at screen mount and refuses a malformed one):

| Id | Shape | Composition |
|---|---|---|
| `TURTLE` | 15 x 8 tiles | 87 + 36 + 16 + 4 + 1, the classic board |
| `PYRAMID` | 12 x 6 | 72 + 40 + 16 + 12 + 4 |
| `FORTRESS` | 12 x 8 | 96 + 32 + 16 |
| `TOWER` | 8 x 12 (portrait) | 96 + 36 + 12 |

The wide layouts scale down to ~25px tiles on a phone in portrait, so
`defaultLayoutForViewport()` in `useMahjongGame.ts` picks `TOWER` the first time
the app opens on a narrow portrait screen. A stored `mahjong-settings` preference
always wins over that.

### Tiles are drawn, not Unicode

`MahjongTileFace.tsx` renders faces from CJK glyphs (東南西北 / 中發白 / 萬 /
flowers / seasons) plus a shared 3x3 pip grid for circles (dots) and bamboo
(bars). The Unicode mahjong block (U+1F000+) is deliberately unused — several
of those code points carry emoji presentation and render inconsistently.

Flowers all share one `matchKey`, as do seasons; everything else matches its
exact twin. Because that means two *different* faces legitimately match
(e.g. 梅 + 菊), both families carry three visual cues so a legal pair doesn't
read as the board accepting a wrong match: a tinted face, a `花` / `季` corner
mark, and a solid colour band along the bottom edge. The band is the one that
has to survive every tile size — the corner glyph is unreadable once Turtle
shrinks tiles to ~25px wide on a phone. Player report, 2026-09-17. The
regression test asserts `FLOWER` and `SEASON` are the ONLY matchKeys that group
distinct faces, so a real cross-match bug can't hide behind this rule. Tile faces scale off the tile's inline `font-size` (set to the tile
height in JS) using `em`, so there are no hardcoded glyph sizes and no container
queries.

### Win celebration

`MahjongTable.tsx` renders a Solitaire-style win overlay: falling confetti,
popping card with a bouncing trophy, a random flavour line, a three-tile stat
row (time / matches / shuffles), a "Perfect clear" badge when `shufflesUsed` is
0, a "New record" badge when the finished run tops the table, and the per-layout
best-times list with the current run highlighted. `useMahjongGame` exposes
`leaderboard` (written in `dispatch` on the clearing move, cleared on DEAL and
RESTART_SAME_TILES).

Two constraints here:

- **Confetti glyphs must not come from the Unicode mahjong block** (U+1F000+).
  Those code points lack emoji-font coverage on common platforms and fall back
  to a blank white box mid-celebration. `\u{1F3B4}` (🎴) carries the
  tile-game flavour safely.
- **Confetti scatter and the flavour line derive from `gameState.seed`**, via
  `createRNG`, not `Math.random()` — react-x rejects impure calls during render,
  and a seeded scatter is also stable across re-renders.

The overlay honours `prefers-reduced-motion` (particles hidden, animations off).
Note when screenshotting it in Playwright: the confetti animation is `infinite`,
so the page never reaches animation-stable and a plain `screenshot()` can catch
the 0.4s fade-in mid-way and look washed out. Pass `animations: 'disabled'`, or
wait ~2s first.

### Sizing

`MahjongTable.tsx` measures the board area with a `ResizeObserver` and picks one
tile width that fits the whole layout, then derives height, layer offset and
board box from it. No hardcoded tile sizes.

### Gotcha: the global disabled-button style

Blocked tiles render as `<button disabled>`, and `src/styles/reset.css` has
`button:disabled { opacity: .5 }` — without the `.mj-tile:disabled { opacity: 1 }`
override the whole stack goes see-through and you can read three layers at once.
The recessed look comes from the `.mj-tile-blocked::after` scrim instead.

### Gotcha: the clock effect

The 1-second `TICK` interval in `useMahjongGame` depends on **phase only**. Keying
it to the whole game state tears the interval down and restarts it on every move,
so a fast player's clock never advances. Recording a cleared board to the
leaderboard happens in `dispatch` (the move that cleared it), not in an effect —
react-x flags `setState` inside an effect as a cascading render.

## Word Wonders (added 2026-09-18)

Solo word game at `src/games/wordwonders/`: swipe a letter wheel to spell words
that fill a crossword, in English or Hebrew. Solo only; the multiplayer screen
is a stub.

### The dictionaries are generated offline, not at build time

`scripts/wordlists/gen_data.py` needs Python + `wordfreq`, so it is NOT part of
`npm run build` — it is run by hand and its output committed:

| File | Source | Words |
|---|---|---|
| `data/words-en.ts` | `word-list` npm package (MIT) | 14,989 (8,548 grid-tier) |
| `data/words-he.ts` | Hspell 1.4 via `dictionary-he` | 30,221 (16,122 grid-tier) |

**Frequency filtering is what makes the game playable, and it is not optional.**
The first cut used the raw lexicons and produced boards demanding SCLATE and
RIVELS in English, and strings that are not words at all in Hebrew — both lists
are spell-checker lexicons, and the packer prefers long words, which lands it
straight in the obscurities. Words are kept at zipf >= 2.8 (counts as a bonus
find) and the crossword may only *demand* words at zipf >= 3.4 (the "grid tier",
stored first in the blob, counted by `*_GRID_COUNT`).

Only the generated lists ship. Hspell is **AGPL**, and its licence covers the
word lists as well as the code, so the raw lexicon is deliberately not a
dependency and not committed.

### Hebrew: the grid stores non-final letters

Five Hebrew letters have a final (sofit) glyph. A crossword cell can be the last
letter of the across word and a middle letter of the down word at once, and only
one glyph fits — so the grid and every match key use the NON-FINAL form (as
printed Hebrew crosswords do), and `engine/hebrew.ts` restores the final form for
anything the player reads as a word.

`toDisplay` works by rule, not a lookup table: 99.96% of the list follows "a word
ending in כמנפצ is written with the final glyph". The 13 loanwords that do not
(קליפ, לפטופ, טרמפ …) live in `HE_NO_SOFIT`.

**`HE_NO_SOFIT` is in its own file** (`data/sofit-exceptions.ts`) rather than in
`words-he.ts`. `hebrew.ts` needs it eagerly, and importing it from the big module
dragged the whole 334 KB Hebrew dictionary into the main chunk. Keep it split.

### Chunking: one dictionary per language, loaded on demand

`engine/dictionary.ts` reaches each list through a dynamic `import()`, so a
player who never opens the Hebrew boards never downloads Hebrew. Built sizes:
game 9 KB gz, English 39 KB gz, Hebrew 77 KB gz. The chunks are `.js`, so the
service worker precaches them and the game still works offline. Each branch of
the loader imports its own module — a shared `const mod = cond ? await import(a)
: await import(b)` unions the two module types and stops compiling.

### Levels are generated, not authored

`data/seeds-{en,he}.ts` hold 320 verified seed words each. A level is
`buildLevel(dict, seedForLevel(seeds, index), index)` — deterministic in
(seed, index), which is why progress is stored as nothing but a level number.

Seeds come from `scripts/gen-wordwonders-seeds.mts`, which takes the
frequency-ranked candidates in `scripts/wordlists/seed_candidates.json` and keeps
only those the **real engine** can build a board from at several level indices.
Re-run it if the dictionaries or the packer change.

### Packer rules (engine/packer.ts)

Greedy: longest word first, then each word takes its best-scoring crossing,
scored on compactness plus interlock with a little noise, retried 24 times.
Two rules keep boards readable, and both are load-bearing:

- the cells immediately before and after a word must be empty, or it glues onto
  a neighbour into one longer nonsense run;
- a cell the word brings in NEW must have empty neighbours across its direction,
  or it forms an unintended two-letter pair. A cell it SHARES is a crossing and
  is fine.

### Gotcha: `picked` holds wheel slots, not letter indices

The wheel is scrambled, so `state.picked` stores positions in `wheelOrder` and
has to be mapped back through it to reach a letter. Indexing `level.letters`
with a slot directly compiles fine and silently mistraces every word — the
regression test caught exactly this.

**Regression test:** `scripts/test-wordwonders.mts` builds a level from every
shipped seed in both languages, checks each grid word is spellable from its own
wheel, and plays 25 boards per language to completion through the real reducer.
```
./node_modules/.bin/esbuild --bundle scripts/test-wordwonders.mts \
  --platform=node --format=esm --outfile=/tmp/test-ww.mjs \
  --log-level=warning && node /tmp/test-ww.mjs
```

## Gem Blocks (added 2026-11-01)

Solo block puzzle at `src/games/gemblocks/`: drop three offered shapes onto a
9x9 board, clear full rows, columns and 3x3 boxes, and collect 14 gems. Solo
only; the multiplayer screen is a stub.

Shares a silhouette with the hidden `woodoku/` game (9x9, three shapes, same
clearing rules) but is a separate reducer and folder: the gem layer, the goal
and the shape catalogue all differ, and Woodoku is unfinished WIP. Don't merge
them without deciding which ruleset survives.

### Gems

Gems rest on squares, filled or not, and are collected when a clear sweeps
their square. They arrive two ways: four are scattered on the opening board
(`seedBoardGems`), and some offered shapes carry one (`OfferedPiece.gemIndex`),
which lands on the board as the shape is placed. A shape that both delivers a
gem AND completes the line collects it in the same move, which is how the
reference game behaves.

**A gem occupies its square in its own right** (`isOccupied(board, gems, r, c)`
in `engine/board.ts`). It counts toward completing a row, column or box, and
nothing can be dropped on top of it. The first cut treated `board` and `gems` as
independent, so a gem's square read as empty: a row of eight blocks plus a gem
refused to clear and the player had to cover the gem first. Reported from play,
2026-11-01. `canPlace`, `placementsFor`, `hasAnyPlacement` and
`findCompletedLines` all take the gems grid for this reason — don't drop the
argument back off. A square held by a gem alone renders with
`.gb-cell-gemseat`, filled-but-cooler, so "occupied" is visible.

Because opening gems are holes nothing can be placed on, `seedBoardGems` puts
at most one in each 3x3 box. Free scatter lets two or three land in one box and
shred the packing: 67% greedy-bot wins against 73% spread.

**Supply is gated on what the player still needs, never on gems already lying
on the board.** A gem can be stranded somewhere that never clears; gating on
board gems would then starve the supply and make 14 unreachable. `makeOffer`
keeps handing gems out until `gemsCollected + trayGems >= goal`, capped at two
per tray so they trickle. The regression test covers exactly this.

### Shape weighting is a difficulty knob, not decoration

`pickWeightedPiece` biases the catalogue toward mid-size shapes
(`WEIGHT_BY_SIZE` in `engine/pieces.ts`). Sampling the 33 shapes uniformly deals
too many five-cell corners, the board silts up and the goal becomes unfair.
With the weighting a greedy bot wins **73%** of games, which is the intended
difficulty. Re-check that number if the catalogue changes.

Measure it over at least 100 seeds. The original 40-seed sample read 85% for a
build that was really 78% over 200 seeds, and that phantom 7 points is easy to
chase.

The catalogue has no 2x2 square, no plus and no 3x3 block — it is the shape set
from the reference game: straight lines 1-5, right-angle corners (2+2, 2+3,
3+3), T's and S/Z's. Shapes never rotate, so every orientation is listed.

### Pointer dragging, and two alignment traps

Dragging uses raw pointer events (repo convention). A press that moves past
`TAP_SLOP` becomes a drag; one that doesn't just selects the shape, so the board
can be tapped instead — that is also the keyboard/mouse path.

Two bugs worth not reintroducing, both found by measuring the rendered DOM:

- **The board's padding belongs to `.gb-board-frame`, not `.gb-board`.** `cellAt`
  maps a pointer position to a square using the grid's own rect; padding on the
  grid shifted every hit test by 6px. The flip side: the cell-size measurement
  must subtract BOTH the board area's own padding and that frame padding
  (`FRAME_PAD`), or the grid is sized to more room than it has and the last
  column is clipped off the right edge of a phone.
- **The grabbed cell is measured off the drawn grid (`.gb-tray-grid`), not the
  tray button.** The button carries 8px of padding and a 44px minimum tap
  target, so its box is bigger than the shape; slicing that box into even
  rows/columns put the grab one row out near a row's edge and the piece landed
  a line off where the player aimed. Measured over the rendered DOM: 3-13% of
  grab points inside a shape were read wrong, which is why it felt intermittent
  rather than broken. Reported from play, 2026-11-02. A grab that lands in a
  hole of an L or an S snaps to the nearest real cell (`nearestPieceCell`).
- **The drag ghost snaps to the landing square** (`dragging.snap`), it does not
  follow the pointer over the board. A free-following ghost drifts up to half a
  cell away from the preview it is supposed to be showing, because the preview
  snaps and the pointer doesn't. Off the board it falls back to following the
  pointer, offset by the grabbed cell rather than the shape's centre.

**Regression test:** `scripts/test-gemblocks.mts` checks the shape catalogue is
connected and normalised, checks rows/columns/boxes clear and collect their
gems, checks that a gem alone completes the line it sits in and cannot be built
on, checks the gem supply cannot stall, and plays 100 full games with a greedy
bot to confirm the goal is actually reachable.
```
./node_modules/.bin/esbuild --bundle scripts/test-gemblocks.mts \
  --platform=node --format=esm --outfile=/tmp/test-gb.mjs \
  --log-level=warning && node /tmp/test-gb.mjs
```

## Pips (added 2026-11-01)

Solo logic puzzle at `src/games/pips/`: fit every domino onto an irregular
board so each coloured region satisfies its clue. Solo only; the multiplayer
screen is a stub.

### The player picks the difficulty; it is not unlocked

A gear in the top bar opens an Easy / Medium / Hard picker. There is no ramp —
`buildLevel(index, difficulty)` takes the difficulty explicitly, and
`PipsProgress` holds the chosen one plus a **counter per track**, so switching
back and forth resumes each where it was left rather than restarting it.

`seedForLevel` folds the difficulty into its hash. Without that, puzzle 1 on
Easy and puzzle 1 on Hard build from the same seed and come back with the same
shape, which reads as a bug.

Saves written before the picker held a single ramped index. `loadProgress`
migrates one onto the track it would have been on rather than resetting it —
a player mid-way keeps their place.

### Clue vocabulary

A region carries one of `SUM` (exact total), `GT`, `LT`, `EQUAL` (all cells the
same) or `DISTINCT` (all different). Cells in no region only have to be covered.
`regionStatus` returns `open | ok | bad`, and **`bad` is permanent** — every
test is monotone in the cells still to be filled, because a pip is never
negative and never above six. That is what lets the solver prune on it and the
UI warn the player mid-board. If you add a clue kind, it must keep that
property or the solver will prune away real solutions.

### The board is grown by laying dominoes, not by carving a shape

`growBoard` places tiles one at a time, so the region is tileable **by
construction** — the growth order is itself a winning line. A carve-then-check
generator would hand back boards that cannot be filled, which is the worst bug
class here. Each candidate tile is scored on how many occupied neighbours it
touches, with jitter, so shapes stay compact enough for a phone without
collapsing into plain rectangles.

### Uniqueness: the padlock pattern again

Same shape as the Escape Room padlock generator. Pin every region to its exact
sum, check that leaves one answer, then walk each region down a ladder of
weaker clues (`NONE` first, then `>`/`<`/`=`/`\u2260` shuffled, exact sum last)
and keep the FIRST rung that still leaves one answer. Regions the ladder empties
are dropped and become loose cells. So the clue set is minimal-ish and varied
rather than a wall of exact sums.

`solve` counts distinct **pip layouts**, not placements: if two tilings show the
player the same grid, the puzzle reads as having one answer. It always extends
from the first uncovered cell in row-major order, so it can only reach right or
down and builds each tiling exactly once.

### Region size is the uniqueness lever, not board size

`regionWeights` in `DIFFICULTY_SPEC` is the knob that matters. A 3-cell region
with only a sum is weak, and boards full of them stay ambiguous no matter how
many times the generator retries:

| hard-board region sizes | non-unique | worst generation |
|---|---|---|
| 1:1:1 (uniform) | 11/150 | 1813 ms |
| 8:10:2 (shipped) | 0/150 | 765 ms |
| no 3-cell regions | 0/150 | 327 ms |

Measured over 600 boards at the shipped weights: 0 non-unique. If you widen
regions, re-measure both columns — the cost shows up as slow generation first
and ambiguous boards second.

`\u2260` is rare on purpose-by-consequence: it is usually true of a region but
almost never strong enough to pin the answer, so the ladder passes it over.
Don't "fix" that by forcing it in — an unsound clue set is worse than a dull one.

### Regions are coloured by graph colouring, not by index

A region is built connected (each cell is added next to one already in it), so
a multi-cell region is always one blob. What went wrong was the COLOUR:
numbering regions 0,1,2,... worked until a hard board had twelve regions
against a ten-colour palette, and the extras wrapped back round. Two
same-coloured regions that happened to touch then read as one scattered
region — which is exactly the sort of thing a player tries to fill with a
single domino. Reported from play, 2026-11-01; it hit 15 of 120 hard boards.

`assignColours` greedily colours the region-adjacency graph (diagonal contact
counts, since two blobs meeting at a corner read as one shape), most-constrained
region first, and among the colours a region may take it picks the one used
LEAST on this board so far. Taking the lowest free index is correct but drab —
it crowded a nine-region board into three tints; spreading gives nine or ten.

`PALETTE` in the renderer must hold exactly `REGION_COLOURS` entries; a short
palette silently reintroduces the bug. The regression test checks both that
every multi-cell region is connected and that no two touching regions share a
colour.

### A placed tile drags back to the tray, one at a time

Tapping a placed tile lifts it; dragging it onto the tray does the same, and the
tray lights up (`.pips-tray-drop`) while it would. Only the tile being dragged
goes back - Clear is the way to empty the board - and the hit test is the tray's
own rect, so a drag that is simply fumbled off the board reverts rather than
silently removing the tile.

### Gotcha: badges hang off the board

A clue badge is pinned to the outer corner of its region, so badges on the right
and bottom edges stick out past the mat. The cell-size measurement reserves
`BADGE_OVERHANG` on both sides (as well as the board area's padding and the
mat's own `MAT_PAD`) or the rightmost badge is clipped by the viewport — the
same trap as the Gem Blocks board overflow.

The mat is drawn as one slightly-oversized rounded square per cell; overlapping
neighbours fuse into a single tray with rounded outer corners, which is far less
work than computing the outline of an arbitrary polyomino.

**Regression test:** `scripts/test-pips.mts` brute-force-verifies every generated
board has exactly one answer, checks each clue rule including its monotonicity,
and replays each generator's own answer through the REAL reducer.
```
./node_modules/.bin/esbuild --bundle scripts/test-pips.mts \
  --platform=node --format=esm --outfile=/tmp/test-pips.mjs \
  --log-level=warning && node /tmp/test-pips.mjs
```

## Strands (added 2026-11-01)

Solo word game at `src/games/strands/`: a 6x8 grid where every letter belongs
to exactly one themed word, plus a spangram that crosses the whole board.
English and Hebrew. Solo only; the multiplayer screen is a stub.

### Why this is a packing problem, not a word problem

There are no crossings — each cell belongs to one word and one word only — so
letters never have to agree with each other. **Any word can be written along any
path of its length.** Generating a board therefore reduces to carving the 48
cells into snaking paths of the right lengths; the words are poured in
afterwards. Don't reach for a crossword-style solver here.

`packPaths` (`engine/packer.ts`) does the carving:

- The **spangram goes first**, on its own terms. It is the longest word and the
  only one with a positional rule (touch two opposite edges), so fitting it
  around the others rarely works. It is walked from one edge with a prune that
  refuses to wander further from the far edge than there are steps left.
- Every other path **starts at the first free cell** in row-major order. Any
  cover has to reach that cell, and committing to it stops the search
  re-deriving one layout in a dozen orders.
- After each path, `stillFillable` checks that every connected blob of free
  cells is a subset-sum of the lengths still unplaced. That one prune is what
  kills the dead ends.

`eachPath` marks `free` as it descends and unmarks on the way back out —
**except when the path is accepted**, where the marks are deliberately left in
place for the caller. Getting that backwards silently frees cells still in use.

### The packer is allowed to fail, and that is the design

Some length sets genuinely cannot be carved out of a 6x8 grid. About 12-17% of
realistic sets fail, and more search budget barely moves it (248/300 at 400k
nodes, 253/300 at 5M, with the worst case going from 0.6s to 4.8s). So
`buildLevel` retries with a **different subset of the theme's words** instead,
which is cheap and always lands: every shipped theme builds a board in both
languages. Don't "fix" the failure rate by raising the node cap.

### Themes are pools, not boards

`data/themes-{en,he}.ts` hold a clue, a spangram and 11-23 candidate words each.
The level builder picks whichever subset's lengths total the free cells exactly
(capped at 9 words for English, 12 for Hebrew), so one theme yields many
different boards and a pool only has to be generous, not exact. **44 English
themes, 36 Hebrew.** Both files are plain literal text, Hebrew included — they
are meant to be edited by hand, so don't convert them to `\uXXXX` escapes.

Two ways a pool can be wrong, both caught by the regression test rather than by
reading it:

- **It cannot reach the target sum.** `body` lost five two-letter words to the
  minimum-length filter and totalled 36 against a target of 41.
- **A "word" contains something that is not a letter.** A grid cell holds one
  letter, so a geresh, an apostrophe or a stray space is written into the board
  as if it were one — `מג׳דרה` did exactly that. The test checks every pool word
  against its language's alphabet.

### Hebrew: author the display form, derive the grid form

Theme words are written the way they are READ, final letters and all.
`gridKey` folds them with `toPlain` (shared with Word Wonders) for the grid,
because one cell holds one glyph, and the authored string stays as the display
form. That sidesteps the sofit exception list entirely — no round-tripping.
The test asserts no final letter ever reaches a Hebrew grid.

Bonus words are checked against the **Word Wonders dictionary**
(`loadDictionary`), which is already chunked per language. A player who never
opens a Hebrew board never downloads Hebrew.

### Letters can be tapped as well as dragged through

`tapOutcome(trace, cell)` in `engine/game-reducer.ts` decides what a press
means, and it lives in the engine rather than the component because it is the
rule, not the rendering: first tap starts a word, a tap on a touching letter
adds it, a tap on the last letter again sends the word, a tap on the only
letter cancels, and a tap anywhere else starts again from there.

The board defers the `submit` outcome to the pointer RELEASE, so a drag that
happens to begin on the last letter is still a drag. A press that moves past
`TAP_SLOP` is a drag and always submits on release; one that does not leaves
the word selected, waiting for the next tap.

### Gotcha: how close the letter discs sit

Two discs of the same word can be neighbours on the grid WITHOUT being
consecutive in the word, and those two are not joined by a bar. If the discs
nearly touch, the sliver of background between them reads as a stray arrowhead
sitting on the word — it looks like a rendering bug and was mistaken for one.
`DISC` is 0.78 of the cell pitch to keep those gaps unmistakably gaps.

**Regression test:** `scripts/test-strands.mts` builds every theme in both
languages, checks each board is an exact cover of snaking paths with a real
spangram, and then plays each board to completion through the REAL reducer by
tracing its own words.
```
./node_modules/.bin/esbuild --bundle scripts/test-strands.mts \
  --platform=node --format=esm --outfile=/tmp/test-strands.mjs \
  --log-level=warning && node /tmp/test-strands.mjs
```

## Wordle (added 2026-11-01)

Solo word game at `src/games/wordle/`: six tries at a five-letter word, in
English or Hebrew, as a Daily (one word a day, the same on every device) or
Endless. Solo only; the multiplayer screen is a stub.

### The repeated-letter rule

`markGuess` claims greens FIRST and removes the letters they use from the pool;
only then does each remaining position look for a yellow. Marking left to right
in one pass instead shows a yellow for a letter whose only copy is already green
somewhere else. This is the classic bug in every Wordle clone and it is
invisible until a player hits it.

The test carries the worked reasoning beside each case, because an expectation
nobody can re-derive is worth nothing: every one of them was wrong on the first
pass and the CODE was right. `AAAAA` against `ABABA` is the sharpest — five A
guessed, three in the answer, so exactly three light up.

### Guesses and answers are different lists, on purpose

| | English | Hebrew |
|---|---|---|
| answers | 1,900ish, common tier minus proper nouns | **303, curated** |
| guesses | **12,578** | ~10,700 |

A player must be able to GUESS an obscure word without being told it is not a
word, but must never be ASKED for one. So:

- **English guesses** come from `data/guesses-en.ts`, generated offline from the
  `word-list` npm package (MIT) and committed — not part of `npm run build`.
  Deliberately NOT frequency-filtered; the filtered list alone offers 3,220 of
  them against this list's 12,578. It is a dynamic import, so it is its own
  31 KB gz chunk and only English players ever fetch it.
- **English answers** are the Word Wonders common tier minus
  `data/not-answers-en.ts`. Names and brands clear a frequency bar easily: a
  sample of 120 dailies served CONGO, COLIN, HENRY, MARIA, HOMER, DIANE, FEDEX
  and WELSH, about one unguessable word a fortnight. They stay valid guesses.
- **Hebrew answers are hand-picked** (`data/answers-he.ts`). Hspell is a
  spell-checker lexicon holding every inflected form by design, so its common
  tier is full of possessives, prefixed forms, conjugated verbs and proper
  nouns — the daily really did serve a first name before this file existed.
  **Morphology heuristics cannot fix it**: Hebrew `ה` is both the possessive
  suffix AND the ordinary feminine ending, so any rule strong enough to drop
  אהבתה also drops אהובה. Measured both ways: the conservative rules still let
  verb inflections and place names through, the aggressive ones deleted good
  nouns. Every curated word was checked against the dictionary before being
  committed, so each is real AND an accepted guess.

An answer that is not an accepted guess cannot be typed in, which makes the
board unwinnable — the test checks that directly, in both languages.

### The daily walks a shuffled list, it does not hash the day

Hashing the day straight to an index repeated words inside a month: with a few
hundred answers, collisions are common. The list is shuffled once with a fixed
per-language seed and the day indexes into that, so no word comes round again
until every one has been used, while consecutive days stay unrelated.

`dayNumber` uses the device's OWN calendar, not UTC, so the word turns over at
the player's midnight rather than at 2am. Rounding absorbs daylight saving.

Only the Daily touches the streak. Endless never does, and `recordDaily`
refuses to count the same day twice.

### Hebrew specifics

The grid holds the non-final form of every letter, as Word Wonders and Strands
do, and the keyboard offers exactly the 22 letters — offering a final form
would let a player type a letter the answer can never contain. The grid and
keyboard are `dir="rtl"` so the first letter sits on the right; the answer is
read back through `toDisplay`, which restores the final letter.

### The result card can be put away

The finished-board card closes (X, Escape, a backdrop tap or "See my board") and
a bar-chart button in the top bar brings it back, because the first cut covered
the board the player had just spent six guesses on with no way out of it.
Reported from play, 2026-11-02.

The dismissal is held as the IDENTITY of the finished board
(`mode:lang:answer:guesses.length`), not a boolean: a new word changes the token
and the card returns on its own, so no effect resets the state - react-x flags
`setState` in an effect as a cascading render.

**Regression test:** `scripts/test-wordle.mts` covers the marking rules with
their reasoning, the keyboard only ever improving, a board played and lost
through the real reducer, the daily being stable all day and different
tomorrow, and both real word lists.
```
./node_modules/.bin/esbuild --bundle scripts/test-wordle.mts \
  --platform=node --format=esm --outfile=/tmp/test-wordle.mjs \
  --log-level=warning && node /tmp/test-wordle.mjs
```

### The game menu

Games are picked from a grid of equal-sized tiles: an icon over the game's
name. Two things to know.

**Icons are inline SVG, in `src/components/lobby/GameIcon.tsx` — not emoji.**
Same reason the Mahjong confetti is not emoji: code points without emoji-font
coverage fall back to blank boxes on common platforms. They draw with
`currentColor` and share one 24x24 viewBox and stroke weight, so the tiles line
up. A game without a case in `marks()` still gets a generic tile rather than an
empty one.

Each game also has a colour, kept in `gameColours.ts` as **space-separated RGB
rather than hex**: the tile sets it as `--game-rgb`, and one value then drives both the
icon (`rgb(var(--game-rgb))`) and the selected tile's tint
(`rgb(var(--game-rgb) / 0.2)`). CSS cannot take an alpha off a hex string, so a
hex would need a second value kept in sync. Selection is that tint rather than
one shared accent, so a picked tile reads as *this game*, picked.

The selector is a **wrapping flex row, not a grid**: the number of games does
not divide evenly into the columns, and a grid stranded the last one or two
tiles against the left edge instead of centring them under the rest. The label
is clamped to two lines so a long name cannot make its tile taller than the
others, and the phone tile width is set by the longest name ("Backgammon") —
below it the label breaks mid-word, which reads as a rendering fault.

**The menu opens on the last game actually PLAYED** (`whist-last-game`).
Written by the `startGame` wrapper that every launch goes through, and by
`handleCreateRoom` — not by `handleGameSelect`, so browsing the tiles does not
change where the menu opens next time. `loadLastGame` checks the stored id
against `GAME_REGISTRY` rather than trusting it: games do get pulled from the
menu (Woodoku and Escape Room both have been), and a stale id would otherwise
crash the header on mount.

### Adding a new game (registry + MainMenu wiring)

When adding any new game (not just an archetype here), there are **five** wiring points — miss the fourth and the menu silently launches Yaniv:

1. `src/types/game-common.ts` — add the `GameType` enum entry.
2. `src/games/registry.ts` — add the `GAME_REGISTRY[...]` entry with lazy-loaded screens.
3. `src/components/lobby/MainMenu.tsx` `GAME_I18N` — required by the strict `Record<GameType, ...>` type, build fails without it.
4. `src/components/lobby/GameIcon.tsx` — add a `case` to `marks()`, and an entry to `COLOURS` in `gameColours.ts`. Neither is a build error, so both are easy to miss: the game just gets a generic grey tile.
5. `src/components/lobby/MainMenu.tsx` `SOLO_GAMES` — **add a solo game to this set.** `handleSinglePlayer` ends with a bare `else` that dispatches Yaniv settings, so a solo game missing from the set silently launches Yaniv. The same set drives the two guards that hide the multiplayer controls, so one entry covers all three. A game WITH multiplayer instead needs its own branch in `handleSinglePlayer` alongside the others.

### Adding a new archetype

1. Create `archetypes/<id>/archetype.ts` and `Component.tsx`.
2. Implement `PuzzleArchetype<S, I>` — all randomness must go through `mulberry32(params.seed)`.
3. Register in `archetypes/index.ts` (`ARCHETYPES[id] = ...`).
4. Add stages referencing the new `archetypeId` to a manifest in `manifest/rounds.ts`.
5. Add i18n keys under `escape.archetype.<id>.*` (plus `escape.archetype.<id>.short` for the round-complete table). EN and HE both required.
6. Add a `validateManifest` regression to the runner — the validator already checks `supportedDifficulties`.

### Critical: render stage host with a key

`StageHost.tsx` mounts the active archetype's `Component` with `key={`${attemptNumber}:${currentStageIndex}`}`. This forces a fresh mount on stage advance and retry, so component-local `useState` (input fields) initializes empty. **Do not replace this with a `useEffect(() => setValue(''), [state])` reset** — react-x lint flags it as "cascading renders" and the key-based approach is the idiomatic fix.

### i18n composite values

Archetype `hint()` and `validate()` return strings like `'escape.padlock.clue.digitAt|3|7'` — a key + pipe-separated params. The Component (not the archetype) splits and calls `t(key, { pos, digit })`. This keeps archetypes pure (no React/i18n dependency) while letting Components localize. Helper signature is `(t: TFn, raw: string) => string` where `TFn = (k: TranslationKey, p?) => string` — using `string` for `k` is a type error because `t` is strictly typed against `TranslationKey`.

## Party Games: Sketch Bluff, Quick Wits, Odd One Out (added 2026-12-06)

Family party game at `src/games/sketch-bluff/`, Jackbox-style: a laptop on the
TV is the HOST (room code, QR, drawings, votes, timer, admin controls), and
players join from their phones' browsers. Each player draws a secret prompt,
the others write fake titles, everyone votes for the real one. Hebrew and
English players play together: every title is shown in both languages.

### Its own rooms, not the seat-based ones

Rooms live under `party/{code}` in the same Realtime DB, NOT `rooms/`. The card
games' `RoomLobby` assumes seats, a host who is also a player and a fixed
player count; none of that fits a TV plus a changing crowd of phones. It reuses
`firebase-config.ts` (anonymous auth, DB) and the i18n context, nothing else.
In the menu it sits in `SOLO_GAMES` so it launches through `GameScreen` and the
Create/Join Room buttons are hidden, and the player-count picker is hidden too (whoever joins from a phone is in).

**The anonymous Firebase uid IS the player id.** Anon auth persists per
browser, so a phone that reloads or drops off wifi signs back in as the same
uid and finds its name, language and score under `players/{uid}`
(`findMyPlayer` → automatic rejoin). Presence re-arms `onDisconnect` on every
`.info/connected` reconnect (`watchPresence`).

### The host owns the game; phones only submit

`engine/host-engine.ts` is pure: `step(room, now, rng)` returns the next
multi-path update or null, and the host commands (`startGame`, `pauseGame`,
`resumeGame`, `skipPhase`, `revealNow`, `endGame`, `backToLobby`) do the same.
Phases: LOBBY → DRAW → (per drawing: FAKE → VOTE → READY_REVEAL → REVEAL) →
SCORES → next round or FINAL. Only the host
client (`hooks/useHostDriver.ts`) calls them, on a 400 ms tick. Phones write
only their own `drawings/r{n}/{uid}`, `fakes/{turnKey}/{uid}`,
`votes/{turnKey}/{uid}`. Because all state is in the DB, a host TV that reloads
resumes mid-round (`reclaimParty` checks `hostUid`).

- **`game.version` guards double transitions.** The driver sends at most one
  update per version and waits for the echo. Every transition must go through
  `nextGame`, which bumps it.
- **Never write `secret` and `secret/{uid}` in one update** (or any path and its
  ancestor) — Firebase rejects overlapping multi-path updates. The regression
  test asserts this for every update the engine produces.
- **No `undefined` in an update** — RTDB rejects it. `nextGame` strips them; the
  test checks.
- **Timers use the server clock** (`.info/serverTimeOffset`). FAKE and VOTE end
  when every *connected* eligible player has submitted, or at
  `deadline + GRACE_MS` so late phone writes still land.
- **DRAW waits for EVERY round player, connected or not, past the deadline.**
  Player feedback (2026-12-06): drawings must not start appearing while someone
  is still drawing. At time-up the phones hand in whatever is on the pad; a
  phone that is asleep or gone is waited for until the host presses "Continue
  without them" (`skipPhase`). Don't put a deadline cut-off back on DRAW.
- **READY_REVEAL is a host gate with no timer.** After VOTE (or after FAKE when
  there is nothing to vote on) the game stops on "All votes are in" until the
  host presses Reveal (`revealNow`). Points are only written on REVEAL.
- **Skip is a flag, not a fake deadline.** `skipPhase` sets
  `game.forceAdvance`, the next tick moves on, and `nextGame` clears the flag
  so it never leaks into the following phase. The test asserts both.
- **Avatars** (`AVATARS` in `types.ts`) are emoji, picked on the join form
  with icons other players hold greyed out. Keep the list to common animals
  and objects; rarer emoji render as blank boxes on some phones (same issue as
  the Mahjong confetti).
- **`useCountdown` computes from props on every render**, not from cached state:
  a cached value showed the previous phase's 0 for a tick after a new deadline
  arrived, and the phone auto-submitted a blank drawing.

### Translation: every option goes through the same Cloud Function

`functions/src/index.ts` → `partyTranslate` (callable, requires auth). It takes
one title and returns `{en, he}` rewritten in one plain style by Claude. The
phone sends its bluff through it before submitting; the host sends each REAL
title through it too (at the start of FAKE). That is the point: if only the
fakes were machine-written, the hand-written real prompt would stand out.

If the function is missing or fails, `translateTitle` never throws — the
bluff goes in untranslated (same text in both slots) and the real title falls
back to its hand-written pair. The game keeps moving, but in that mode the
real title IS distinguishable; it is a fallback, not a design.

Deploying the function is manual (CI deploys Hosting only): Blaze plan,
`firebase functions:secrets:set ANTHROPIC_API_KEY`, then
`firebase deploy --only functions`.

**DB rules must allow `party/`.** The production rules live in the Firebase
console, not in this repo (deliberately: adding a `database` block to
`firebase.json` would make `firebase deploy` overwrite them). If they only
open `rooms/`, Sketch Bluff fails at create/join with permission-denied.

### Three games, one room (`room.mode`)

The menu tile is "Party Games". One `party/{code}` room runs any of three
games, chosen on the TV lobby (`setMode`, only in LOBBY or FINAL), so phones
stay joined while the host switches. `room.mode` missing means `sketch`.

| mode | game | engine | content | ids | min players |
|---|---|---|---|---|---|
| `sketch` | Sketch Bluff | `host-engine.ts` (`stepSketch`) | `data/prompts.ts` (80) | `p###` | 2 |
| `quips` | Quick Wits | `quips-engine.ts` | `data/quips.ts` (80) | `q###` | 3 |
| `spy` | Odd One Out | `spy-engine.ts` | `data/spy-pairs.ts` (100) | `s###` | 3 |

`step` handles pause, LOBBY, SCORES and FINAL for every mode, then dispatches
by mode. Shared helpers live in `engine/common.ts` (keeps the mode engines from
importing `host-engine`, which imports them). Settings shown per mode come from
`MODE_SETTINGS`; read a setting with `settingOf` (old rooms lack the new keys).

- **Quick Wits**: ANSWER -> per matchup (VOTE -> READY_REVEAL -> REVEAL) ->
  SCORES. Players are shuffled; matchup i is prompt i answered by p[i] and
  p[i+1], so everyone answers two and every prompt has two authors. A matchup
  nobody answered is skipped; one with a single answer is a forfeit win.
  250 per vote, +500 for a sweep (at least 2 votes).
- **Odd One Out** ("similar word" rule): everyone gets the same word except one
  random player, who gets the pair's other word and is NOT told. Two clue laps
  (CLUE), then VOTE -> READY_REVEAL -> REVEAL. The current lap's clues stay
  hidden on the TV until the lap ends. Caught = strictly the most votes (a tie
  lets them escape). 500 per correct voter, 1000 for an escape. The phone
  refuses a clue containing the player's own word in either language.

### Content is dealt randomly, never in order

`pickFresh` draws at random from the items not in `usedPrompts`; when a pool
runs dry, only THAT pool's ids are forgotten. One `usedPrompts` list covers all
three games, which is why **ids must be unique across every content file**
(the prefixes above; the test checks). The host device also keeps a history in
localStorage (`party-dealt-history`, last 600 ids), merged in by
`startGame(room, now, rng, history)`, so a NEW room on the same TV doesn't
repeat what was just played. That is per host device, not global.

### RTDB drops empty objects and arrays

`{a: [], b: ['x']}` comes back as `{b: ['x']}`. Every read of a map the engine
wrote (`reveal.votesByOption`, `reveal.deltas`, `answers`, `clues`) must use
`?.` / `?? []`. This crashed the TV at the first Quick Wits reveal with no
votes on one side. The test's fake room (`pruneEmpty`) now drops empties the
same way, so the bug class shows up there.

### Translation kinds

`partyTranslate` takes `kind`: `title` (flat Sketch Bluff style, lowercased),
`answer` (keep the joke, adapt puns; sent with the prompt as `context`) and
`clue` (one word). An old deployed function ignores `kind` and translates
everything as a title, so redeploy functions after changing them.

### Local testing with the emulators

`VITE_FIREBASE_EMULATORS=true` (dev builds only) points the app at
`firebase emulators:start --only database,auth` (9000 / 9099) and the
functions emulator (5001). Without the functions emulator, translation takes
the fallback path above.

**Regression test:** `scripts/test-sketch-bluff.mts` plays full games through
the REAL engine against an in-memory room that applies updates the way
Firebase does: prompt dealing, waiting rules, truth-equal and duplicate
bluffs, scoring, pause/resume, skip, disconnects, rounds, play-again, plus
Quick Wits and Odd One Out games, random no-repeat dealing across rooms and
mode switching.
```
./node_modules/.bin/esbuild --bundle scripts/test-sketch-bluff.mts \
  --platform=node --format=esm --outfile=/tmp/test-sb.mjs \
  --log-level=warning && node /tmp/test-sb.mjs
```

## Things to NOT do

- Don't hardcode tile sizes — use the tier system / CSS custom props.
- Don't let Sketch Bluff phones advance the game, and don't translate only the bluffs — the real title must go through `partyTranslate` too or it stands out (see "Sketch Bluff" above).
- Don't validate the builder without sorting first.
- Don't add new `any` types — fix the pre-existing ones if you touch the file.
- Don't mock the Firebase room manager in tests — use the real Firebase emulator if you must.
- Don't skip i18n. Hebrew is a first-class language.
- Don't classify "new" Israeli Rummy melds by card value — use ID-based identification (see "First meld" above).
- Don't reintroduce a rotation/landscape overlay — the portrait + wrapping-rows layout is the target.
- Don't call `screen.orientation.lock(...)` — it requires fullscreen and silently rejects on most devices.
- Don't sample the Gem Blocks shapes uniformly — the weighting is what keeps the 14-gem goal fair (see "Gem Blocks" above).
- Don't ship Word Wonders word lists without the frequency filter, and don't add the raw Hspell lexicon as a dependency (AGPL) — see "Word Wonders" above.
- Don't replace the Mahjong pair-assignment dealer with a random shuffle — it would deal unfinishable boards (see "Mahjong Solitaire" above).
- Don't grow the Pips board by carving a shape and hoping it tiles, and don't add a clue kind whose `bad` verdict can later come good — the solver prunes on that being permanent (see "Pips" above).
- Don't source Wordle ANSWERS from a spell-checker lexicon or a raw frequency list — Hebrew needs the curated file and English needs the proper-noun stop-list, and neither can be replaced by a morphology rule (see "Wordle" above).
- Don't try to drive the Strands packer's failure rate to zero with a bigger node budget — retrying with a different subset of the theme's words is the mechanism, and the budget buys almost nothing (see "Strands" above).
- Don't naively append in the bot layoff loop. `canLayOff` is true if EITHER append OR prepend yields a valid meld (low-end run extensions like 10♣→[J♣,Q♣,K♣] only work as prepend). Always test both `[...meld.cards, card]` and `[card, ...meld.cards]` against `isValidMeld` and pick the valid arrangement — appending blindly produced positionally-invalid runs and `selfValidateCommit` then reverted the entire turn (the "bots only play sets, never lay off" symptom). Regression: `scripts/test-bot-layoff.mts`.
