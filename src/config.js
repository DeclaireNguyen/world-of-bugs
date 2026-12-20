/* NET DROP - all tuning constants. Nothing gameplay-related is hard-coded elsewhere. */
window.CFG = {
  // world
  BASE_W: 1000, BASE_H: 640,
  FIELD: { l: 52, t: 56, r: 948, b: 584 },
  FIELD_CX: 500, FIELD_CY: 320, FIELD_HW: 448, FIELD_HH: 264,
  FIELD_GROWTH: 0.0020,     // field scale per second survived
  FIELD_MAX_SCALE: 2.0,
  FIELD_VIEW_MAX: 0.95,     // hard cap: the field never fills more than this share of the frame
  FIELD_START: 0.72,        // world-space field scale at the start of a run (its actual size, not its on-screen size)
  CAM_ZOOM_MAX: 1.5,        // camera may zoom in this far to make the field fill the frame
  FIELD_START_SCALE: 1.06,  // field scale pinned on screen at the start of a run

  // net: rectangle dragged from corner A to the opposite corner B
  RECT_MIN: 40, RECT_MAX: 150,
  DELAY_MIN: 0.28, DELAY_MAX: 0.95,
  CATCH_FUDGE: 0.5,
  NEAR_MISS_MARGIN: 16,
  COOLDOWN: 0.12,

  // score
  MULTI_STEP: 0.1, MULTI_MAX: 2.0,
  MEDALS: [15, 30, 50, 80],

  // survival: the energy bar - fills on catches, always drains, drains faster over time
  // Energy is measured in hundredths of a bar (x100 scale): 100 = one full bar,
  // so the bar can hold up to 2.0 bars worth = 200.
  ENERGY_START: 80, ENERGY_MAX: 400,
  ENERGY_MAX_START: 50, ENERGY_MAX_GROWTH: 0.3,  // the bar's ceiling starts low and grows to ENERGY_MAX
  DRAIN_BASE: 2.5, DRAIN_RAMP: 0.015,
  DRAIN_PER_CATCH: 0.025,            // +2.5/s drain per 100 bugs caught
  ENERGY_PICKUP_FRAC: 0.10,           // coin / buff bugs: a flat 10% of the bar
  MISS_PENALTY_FRAC: 0.10,            // energy lost on an empty drop = 10% of the bar's current maximum

  // difficulty
  WAVE_SECONDS: 20,
  SPAWN_BASE: 2.4, SPAWN_MIN: 0.50,
  SPAWN_CAP_EXP: 0.55,                // cap limit = SPAWN_BASE x (BUG_CAP_BASE / cap)^EXP - bigger cap, faster spawn
  SPAWN_MIN_START: 2.0,             // time limit starts strict and eases down over the run
  SPAWN_MIN_RAMP: 0.010,             // time limit -= this much per second elapsed (hits the floor at ~150 s)
  SPEED_RAMP: 0.035, SPEED_MAX: 1.9, SCORE_SPEED: 0.0004,
  BUG_CAP_BASE: 2, BUG_CAP_MAX: 24,
  BUG_CAP_STEP: 1,                  // cap steps get more expensive: +1 catch (total 1), +2 (total 3), +3 (total 6) ...
  CATCH_CARRY: 0.5,                  // share of the wave's catch credit kept into the next wave
  // spawn order: each entry unlocks one step of the cap, one at a time.
  // New bug types are introduced by the biggest bug cap reached in the run, not by the wave number.
  INTRO_CAP: { fly: 5, beetle: 8, bee: 12, grasshopper: 16 },
  // buffs (unlocked / upgraded with money)
  BUFF_MAX_LEVEL: 5,
  BUFF_COST: [15, 30, 55, 90, 140],   // cost to reach the next level (index = current level)
  BUFF_DURATION: 7, BUFF_DURATION_PER_LEVEL: 1,
  BUFF_LIFE: 9,                       // seconds a buff bug stays on screen
  BUFF_EARLY_CAP: 5,                  // buff bugs only start appearing once the bug cap is above this
  BUFF_SPAWN_MIN: 12, BUFF_SPAWN_MAX: 15,
  COIN_SPAWN_MIN: 10, COIN_SPAWN_MAX: 15,   // random after the first two coin bugs
  COIN_SPAWN_FIRST: 6, COIN_SPAWN_SECOND: 8, // the first coin bug at 6 s, the second 8 s later
  BUFF_RAPID_DELAY: 0.45,             // drop-delay multiplier while active
  BUFF_CALM_DRAIN: 0.2,               // calm buff: energy drains at this share of the normal rate
  SHINY_ODDS: 1 / 1000,               // shiny variant: catching it refills the whole energy bar
  PRISMATIC_ODDS: 1 / 10000,          // prismatic: rarer rainbow variant (a shiny), same reward
  BUFFS_ENABLED: false,               // buff bugs + buff effects are temporarily switched off
  BUFF_WIDE_BONUS: 70,                // added to the net's max size while active
  BUFF_SWARM_SPAWN: 0.55, BUFF_SWARM_CAP: 1.5,

  // money
  COIN_LIFE: 9, COIN_MIN: 3, COIN_MAX: 6,
  SURVIVAL_MONEY_PER_SEC: 0.8,

  // maps: each one changes the palette and the difficulty curve.
  // overrides replace the matching difficulty constants while that map is active.
  MAPS: [
    {
      id: 'meadow', name: 'Meadow',
      colors: {
        bg: '#26261f', field: '#a9c964', fieldEdge: '#8fb24b',
        flower: '#f2c14a', flowerIn: '#e09a2d',
      },
      // the bright map has its own cast: a hopping grasshopper and a camouflaged stick bug
      roster: { beetle: 'stick' },
    },
    {
      id: 'night', name: 'Night Bog',
      colors: {
        bg: '#0d0b1a', field: '#3b4a5e', fieldEdge: '#26364a',
        flower: '#7a6bd8', flowerIn: '#4a3fa0',
      },
      overrides: {
        SPAWN_MIN: 0.42,
        DRAIN_BASE: 2.8,           // the bar runs out sooner than on the meadow
        DRAIN_PER_CATCH: 0.0375,   // 1.5x the meadow's drain per caught bug
        FIELD_GROWTH: 0.0023,
        BUG_CAP_STEP: 1.2,
      },
      bugVariants: {
        moth:      { colors: { wing: '#8f7fd8', body: '#cfc4ff', accent: '#4a3fa0' } },
        butterfly: { colors: { wing: '#ff9ecb', body: '#3a2a44', accent: '#b5447a' } },
        beetle:    { stats: { speed: 52 } },
      },
      // the night cast: a cricket, a ghost moth and a hanging spider
      roster: { fly: 'cricket', bee: 'ghostmoth', grasshopper: 'spider' },
    },
  ],

  // bugs: speed u/s, r, pts. tier groups them by how hard they are (1 = easiest).
  BUGS: {
    moth:       { tier: 1, speed: 36, r: 16, pts: 4,  archetype: 'drifter' },
    fly:        { tier: 2, speed: 48, r: 14, pts: 5,  archetype: 'zigzag', turnEvery: 1.3, telegraph: 0.22, turnMin: 20, turnMax: 45 },
    butterfly:  { tier: 1, speed: 48, r: 15, pts: 4,  archetype: 'floater' },
    bee:        { tier: 4, speed: 101, r: 14, pts: 8,  archetype: 'orbiter', orbitMin: 58, orbitMax: 95 },
    beetle:     { tier: 3, speed: 40, r: 18, pts: 6, archetype: 'tank', bounce: true, armorClosed: 2.5, armorOpen: 4.5, armorWarn: 1.0 },
    // meadow-only cast
    grasshopper: { tier: 5, speed: 22, dash: 120, r: 15, pts: 10, archetype: 'dasher', hover: 0.32, dashTime: 1.1, telegraph: 0.28 },
    stick:      { tier: 3, speed: 26, r: 14, pts: 6, archetype: 'drifter' },
    // night-only cast
    cricket:    { tier: 2, speed: 46, r: 14, pts: 5,  archetype: 'hopper', hopTime: 0.28, restTime: 0.55 },
    ghostmoth:  { tier: 4, speed: 49, r: 15, pts: 8,  archetype: 'phaser', phaseOn: 1.5, phaseOff: 4.0 },
    spider:     { tier: 5, speed: 40, r: 15, pts: 10, archetype: 'swinger' },
    coin:       { speed: 105, r: 15, pts: 0,  archetype: 'evader' },
    buff_rapid: { speed: 140, r: 14, pts: 0,  archetype: 'evader', buff: 'rapid' },
    buff_wide:  { speed: 126, r: 14, pts: 0,  archetype: 'evader', buff: 'wide' },
    buff_swarm: { speed: 154, r: 14, pts: 0,  archetype: 'evader', buff: 'swarm' },
    buff_calm:  { speed: 133, r: 14, pts: 0,  archetype: 'evader', buff: 'calm' },
  },

  // palette (flat paper-cut look)
  COLORS: {
    bg: '#26261f', field: '#a9c964', fieldEdge: '#8fb24b',
    flower: '#f2c14a', flowerIn: '#e09a2d',
    white: '#fffdf5', ink: '#33332a', inkSoft: '#6b6b5c',
    netHandle: '#7a5230',
    good: '#6ee7a0', great: '#ffd75e', bad: '#ff7b6b',
    coin: '#ffcf3f', coinDark: '#e09a2d',
  },
};
