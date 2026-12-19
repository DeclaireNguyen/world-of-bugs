# NET DROP — Implementation Plan
Companion to `design/GDD.md`. Starting point: existing prototype `index.html` + `game.js` (read-only for this task).

## 0. Starting point (what the prototype already gives us)
- Canvas 2D loop, DPR-aware `resize()`, world of `BASE_W 1000 × BASE_H 640`, letterboxed `view.S`.
- 5 bug types with wander/turn/dwell motion, soft field boundary steering.
- Fixed-radius (`52`) tap-to-drop net, judge 60 ms after drop, combo ×1.0–1.9, 60 s timer, best in `localStorage`.
- Particles, score pops, screen shake, title/over screens, keyboard start/retry.
- **Reusable as-is:** view/resize, bug rendering, field drawing, particles/pops, game-state skeleton.
- **To be replaced:** tap-to-drop → press-drag-release; fixed radius → size-scaled radius + drop delay; timer → waves + strikes; motion → archetype rules + telegraphs.

## 1. File structure
Keep it a small, single-page game. No build step.
```
index.html          # canvas + minimal HUD DOM (or all-canvas), meta viewport
game.js             # entry: state machine, loop, input  (keep name)
src/
  net.js            # press/drag/release, radius->delay, landing judge, tiers
  bugs.js           # archetypes, spawner, telegraphs, clusters
  waves.js          # wave director, escalation, breathers, strikes
  score.js          # scoring, combo, medals, persistence, seeded RNG
  fx.js             # particles, pops, hitstop, shake, audio cues
  input.js          # pointer + keyboard normalization
  config.js         # ALL tuning constants (see §4)
design/             # this doc set
```
Migration: extract sections of `game.js` into `src/*` in one refactor commit (M1) with zero behavior change, then change mechanics.

## 2. Milestones
- **M0 — Paper & decisions (½ day).** Paper-test circle vs. rectangle drag; settle strikes vs. timer; confirm anchor-fixed sizing. No code.
- **M1 — Refactor, no behavior change (1 day).** Split prototype into modules + `config.js`. Parity check: old game plays identical.
- **M2 — Net v2 vertical slice (2–3 days).** Press-drag-release, size→delay, tiers, near-miss, strike. Fixed bug set (Moth/Fly/Butterfly). Timer off; endless spawns; 3 strikes. *This is the go/no-go.*
- **M3 — Wave director (1–2 days).** Waves, escapers, breathers, archetype unlocks, speed ramp.
- **M4 — Scoring & replay (1–2 days).** Medals, best, ghost notch, over-screen nudge, retry flow, telemetry (run length, drops, catch rate, tier mix).
- **M5 — Juice & audio (1–2 days).** Whooshes, tier chimes, hitstop caps, net visuals, wave bell.
- **M6 — Polish & optional daily (2 days).** Reduced motion, keyboard, assist, seeded daily if time allows.
- **M7 — Playtest & tune (ongoing).** Recalibrate constants from §4 with real data.

## 3. Ordered work items
1. `config.js` with every constant; nothing hard-coded elsewhere.
2. Extract view/field/bugs/fx from `game.js` into modules (pure move).
3. `input.js`: unify pointer + keyboard into `{down, move, up}` in world coords.
4. `net.js` state machine (`IDLE→ARMING→SIZING→LOCKED→DROPPING→JUDGING→COOLDOWN`).
5. Radius→delay mapping, countdown arc, rim close.
6. Landing judge: catch test, tier by `k`, near-miss by rim distance, strike logic.
7. Score/combo/multi + medal thresholds + persistence.
8. `bugs.js` archetypes one at a time (Drifter → Floater → Zigzag → Orbiter → Tank → Dasher), each with telegraph.
9. Cluster spawner + rarity weights.
10. `waves.js` director with escalation table and breathers.
11. Over/title screens (glyphs, medal stamp, count-up).
12. `fx.js` audio cues + hitstop caps.
13. Accessibility passes + reduced motion.
14. Telemetry to console/`localStorage` for tuning.
15. Playtest 5–10 people, update §4.

## 4. Tuning constants (initial values)
```js
// net
R_MIN = 36; R_MAX = 140;
DELAY_MIN = 0.08; DELAY_MAX = 0.63;      // seconds, linear in radius
CATCH_FUDGE = 0.5;                        // bug.r * this added to radius
JUDGE_GRACE = 0.033;                       // 2 frames
NEAR_MISS_MARGIN = 18;                     // units outside rim
COOLDOWN = 0.15; COOLDOWN_NEAR = 0.25;
TIER_PERFECT = 0.30; TIER_GREAT = 0.60;   // k thresholds
TIER_MULT = { perfect: 2.0, great: 1.5, good: 1.0 };

// score
COMBO_STEP = 0.1; COMBO_MAX = 3.0; COMBO_WINDOW = 2.5;
MULTI_STEP = 0.25; MULTI_MAX = 2.0;
MEDALS = [800, 1600, 3000, 5000];          // bronze, silver, gold, diamond

// run
STRIKES = 3;
WAVE_SECONDS = 20; BREATHER = 3;
SPAWN_BASE = 1.4; SPAWN_DECAY = 0.88; SPAWN_MIN = 0.28;
SPEED_RAMP = 0.06; SPEED_MAX = 1.8;
BUG_CAP_BASE = 8; BUG_CAP_PER_WAVE = 3; BUG_CAP_MAX = 38;
SURGE_EVERY = 3; SURGE_MULT = 1.4; SURGE_SECONDS = 8;

// bugs (speed u/s, r, pts)
MOTH   = { speed: 30, r: 16, pts: 5,  archetype: 'drifter' };
FLY    = { speed: 55, r: 14, pts: 10, archetype: 'zigzag', turnEvery: 0.8, telegraph: 0.15 };
BUTTER = { speed: 40, r: 15, pts: 10, archetype: 'floater' };
BEE    = { speed: 60, r: 14, pts: 15, archetype: 'orbiter' };
BEETLE = { speed: 22, r: 18, pts: 20, archetype: 'tank', bounce: true };
DRAGON = { speed: 10, dash: 90, r: 15, pts: 25, archetype: 'dasher', hover: 0.9, dashTime: 0.35, telegraph: 0.25 };
```
All provisional; recalibrate after M2 playtest.

## 5. Vertical slice (M2) acceptance
- Drag sizing feels one-thumb natural; delay difference between min and max is *felt*.
- A cluster of 3+ can be scooped with a mid net if led correctly.
- Perfect on a single bug is satisfying and repeatable.
- Near-miss-only is clearly distinguished from a true miss.
- 3 strikes end a run in 30–90 s for a new player.
- Zero text needed to understand the slice after one ghost-hand demo.

## 6. Test / playtest plan
- **Unit-ish checks (manual console):** radius→delay monotonic; tier boundaries at k = 0.30/0.60/1.0; near-miss at rim + 18; strike accounting; combo decay.
- **Determinism:** seeded RNG produces identical spawn sequence.
- **Device pass:** touch (phone), mouse (desktop), keyboard; portrait + landscape; low-DPR and 120 Hz.
- **Playtest protocol (5–10 people, mixed ages):** 5 runs each, think-aloud only on run 1. Log run length, drops, catch rate, tier mix, retries, and one-line "would you play again?".
- **Tuning targets:** catch rate 55–75 %, near-miss-only < 20 %, retry ≥ 60 %, median run 45–90 s.
- **A/B:** rectangle vs. circle net; strikes vs. timer; combo cap 2.0 vs. 3.0.

## 7. What to cut
- Fleeing / splitting / boss bugs.
- Power-ups, bombs, slow-mo, magnet.
- Leaderboards, accounts, cloud save.
- Collection album, shop, currency (permanently out).
- Landscape-specific layouts (support, don't optimize).
- Daily seed if M6 runs short (nice-to-have).
- Bug #6 (Dragonfly) if it doesn't playtest well.
- Tutorial screens; max one ghost-hand hint.
