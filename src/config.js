/* NET DROP - all tuning constants. Nothing gameplay-related is hard-coded elsewhere. */
window.CFG = {
  // world
  BASE_W: 1000, BASE_H: 640,
  FIELD: { l: 52, t: 56, r: 948, b: 560 },
  FIELD_CX: 500, FIELD_CY: 308, FIELD_HW: 448, FIELD_HH: 252,
  FIELD_GROWTH: 0.0020,     // field scale per second survived
  FIELD_MAX_SCALE: 2.0,
  FIELD_VIEW_MAX: 0.8,      // hard cap: the field never fills more than this share of the frame
  FIELD_START_SCALE: 0.72,  // field scale at the start of a run - the camera pins the field to this on-screen size

  // net: rectangle dragged from corner A to the opposite corner B
  RECT_MIN: 40, RECT_MAX: 150,
  DELAY_MIN: 0.28, DELAY_MAX: 0.95,
  CATCH_FUDGE: 0.5,
  NEAR_MISS_MARGIN: 16,
  COOLDOWN: 0.12,

  // score
  COMBO_STEP: 0.1, COMBO_MAX: 2.0, COMBO_WINDOW: 2.5,
  MULTI_STEP: 0.1, MULTI_MAX: 1.5,
  MEDALS: [15, 30, 50, 80],

  // survival: the energy bar - fills on catches, always drains, drains faster over time
  ENERGY_START: 0.8, ENERGY_MAX: 1,
  ENERGY_MAX_START: 0.99, ENERGY_MAX_GROWTH: 0.003,  // the bar's ceiling starts low and grows to ENERGY_MAX
  DRAIN_BASE: 0.031, DRAIN_RAMP: 0.00026,
  GAIN_BASE: 0.02, GAIN_PER_POINT: 0.0025,
  GAIN_COIN: 0.09, GAIN_BUFF: 0.09,   // flat energy for catching coin / buff bugs
  MISS_PENALTY_FRAC: 0.10,            // energy lost on an empty drop = 10% of the bar's current maximum

  // difficulty
  WAVE_SECONDS: 20,
  SPAWN_BASE: 1.8, SPAWN_DECAY: 0.92, SPAWN_MIN: 0.30,
  SPEED_RAMP: 0.035, SPEED_MAX: 1.9, SCORE_SPEED: 0.0004,
  BUG_CAP_BASE: 2, BUG_CAP_PER_WAVE: 2.0, BUG_CAP_MAX: 24,
  CATCH_TARGET_BASE: 2, CATCH_TARGET_PER_WAVE: 0.5,  // catches needed to fully unlock the wave's spawn/cap
  CATCH_CARRY: 0.5,                  // share of the wave's catch credit kept into the next wave
  SPAWN_UNLOCK_SHARE: 0.4,           // spawn speed unlocks at this share of the catch target (faster than the cap)
  SPAWN_GRACE: 2.5,                  // if the field is (almost) empty, spawn immediately instead of waiting
  // new bug types are introduced by the biggest bug cap reached in the run, not by the wave number
  INTRO_CAP: { fly: 7, bee: 11, beetle: 15, dragonfly: 19, stick: 15, grasshopper: 19, cricket: 7, ghostmoth: 11, spider: 19 },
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
  SHINY_ODDS: 1 / 10000,              // shiny variant: catching it refills the whole energy bar
  BUFF_WIDE_BONUS: 70,                // added to the net's max size while active
  BUFF_SWARM_SPAWN: 0.55, BUFF_SWARM_CAP: 1.5,

  // money
  COIN_LIFE: 9, COIN_MIN: 3, COIN_MAX: 6,
  COMBO_MONEY: [[3, 2], [5, 5]],      // [bugs caught in one drop, money]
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
      roster: { beetle: 'stick', dragonfly: 'grasshopper' },
    },
    {
      id: 'night', name: 'Night Bog',
      colors: {
        bg: '#0d0b1a', field: '#3b4a5e', fieldEdge: '#26364a',
        flower: '#7a6bd8', flowerIn: '#4a3fa0',
      },
      overrides: {
        SPAWN_DECAY: 0.915,        // spawn speeds up a little faster
        SPAWN_MIN: 0.24,
        DRAIN_BASE: 0.034,        // the bar runs out a little sooner
        FIELD_GROWTH: 0.0023,
        BUG_CAP_PER_WAVE: 2.3,
      },
      bugVariants: {
        moth:      { colors: { wing: '#8f7fd8', body: '#cfc4ff', accent: '#4a3fa0' } },
        butterfly: { colors: { wing: '#ff9ecb', body: '#3a2a44', accent: '#b5447a' } },
        beetle:    { stats: { speed: 52 } },
      },
      // the night cast: a cricket, a ghost moth and a hanging spider
      roster: { fly: 'cricket', bee: 'ghostmoth', dragonfly: 'spider' },
    },
  ],

  // bugs: speed u/s, r, pts
  BUGS: {
    moth:       { speed: 36, r: 16, pts: 5,  archetype: 'drifter' },
    fly:        { speed: 48, r: 14, pts: 12, archetype: 'zigzag', turnEvery: 1.3, telegraph: 0.22, turnMin: 20, turnMax: 45 },
    butterfly:  { speed: 48, r: 15, pts: 8,  archetype: 'floater' },
    bee:        { speed: 72, r: 14, pts: 15, archetype: 'orbiter' },
    beetle:     { speed: 40, r: 18, pts: 25, archetype: 'tank', bounce: true, armorClosed: 2.0, armorOpen: 5.0, armorWarn: 0.5, closedSlow: 0.45 },
    dragonfly:  { speed: 12, dash: 150, r: 13, pts: 40, archetype: 'dasher', hover: 0.62, dashTime: 0.46, telegraph: 0.20 },
    // meadow-only cast
    grasshopper: { speed: 14, dash: 165, r: 15, pts: 40, archetype: 'dasher', hover: 0.55, dashTime: 0.4, telegraph: 0.24 },
    stick:      { speed: 26, r: 14, pts: 25, archetype: 'skitter' },
    // night-only cast
    cricket:    { speed: 46, r: 14, pts: 12, archetype: 'hopper', hopTime: 0.28, restTime: 0.55 },
    ghostmoth:  { speed: 58, r: 15, pts: 15, archetype: 'phaser', phaseOn: 1.5, phaseOff: 1.1 },
    spider:     { speed: 40, r: 15, pts: 40, archetype: 'swinger', biteFrac: 0.05 },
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
