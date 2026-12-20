/* NET DROP - drag a rectangle net from one corner to the opposite corner, release to drop.
   Survive: the energy bar always drains (faster over time) and refills on catches.
   Catch buff bugs and coin bugs for temporary buffs and money; the field grows as you survive longer. */
(() => {
'use strict';

const CFG = window.CFG;
// a live copy of the palette: the active map's colours are merged in at runtime
const C = Object.assign({}, CFG.COLORS);
const TAU = Math.PI * 2;

/* ==================== view ==================== */
const cvs = document.getElementById('c');
const ctx = cvs.getContext('2d');
const view = { W: 0, H: 0, dpr: 1, S: 1, ox: 0, oy: 0 };

function resize() {
  view.W = window.innerWidth;
  view.H = window.innerHeight;
  view.dpr = Math.min(window.devicePixelRatio || 1, 2);
  cvs.width = Math.round(view.W * view.dpr);
  cvs.height = Math.round(view.H * view.dpr);
  view.S = Math.min(view.W / CFG.BASE_W, view.H / CFG.BASE_H);
  view.ox = (view.W - CFG.BASE_W * view.S) / 2;
  view.oy = (view.H - CFG.BASE_H * view.S) / 2;
}
window.addEventListener('resize', resize);
resize();

/* ==================== helpers ==================== */
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function angDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}
const toWorld = (x, y) => {
  const cx = CFG.BASE_W / 2, cy = CFG.BASE_H / 2, z = G.camZoom || 1;
  return {
    x: cx + ((x - view.ox) / view.S - cx) / z,
    y: cy + ((y - view.oy) / view.S - cy) / z,
  };
};

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} },
};

// The field grows outward from the centre as the run goes on.
const F = { l: 0, t: 0, r: 0, b: 0 };
function fitField(scale) {
  const hw = CFG.FIELD_HW * scale, hh = CFG.FIELD_HH * scale;
  F.l = CFG.FIELD_CX - hw; F.r = CFG.FIELD_CX + hw;
  F.t = CFG.FIELD_CY - hh; F.b = CFG.FIELD_CY + hh;
}
// Camera zoom that keeps the field pinned to its on-screen size for a given field scale.
// Shared by the menu preview and the first frame of a run so entering the game never pops.
function camTargetFor(fieldScale) {
  const maxW = CFG.BASE_W * CFG.FIELD_VIEW_MAX, maxH = CFG.BASE_H * CFG.FIELD_VIEW_MAX;
  const pinW = 2 * CFG.FIELD_HW * CFG.FIELD_START_SCALE, pinH = 2 * CFG.FIELD_HH * CFG.FIELD_START_SCALE;
  return Math.min(CFG.CAM_ZOOM_MAX,
    maxW / (2 * CFG.FIELD_HW * fieldScale),
    maxH / (2 * CFG.FIELD_HH * fieldScale),
    pinW / (2 * CFG.FIELD_HW * fieldScale),
    pinH / (2 * CFG.FIELD_HH * fieldScale));
}
const inField = p => p.x >= F.l && p.x <= F.r && p.y >= F.t && p.y <= F.b;

/* ==================== map / difficulty ==================== */
// The base tuning lives in CFG; the active map can override some of it.
// applyMap() writes the overrides straight into CFG and restores BASE when switching back.
const BASE = {
  SPAWN_BASE: CFG.SPAWN_BASE, SPAWN_MIN: CFG.SPAWN_MIN, DRAIN_BASE: CFG.DRAIN_BASE,
  DRAIN_PER_CATCH: CFG.DRAIN_PER_CATCH,
  FIELD_GROWTH: CFG.FIELD_GROWTH, BUG_CAP_STEP: CFG.BUG_CAP_STEP,
};

function applyMap(m) {
  G.map = m;
  for (const k in BASE) CFG[k] = k in (m.overrides || {}) ? m.overrides[k] : BASE[k];
  for (const k in CFG.COLORS) C[k] = CFG.COLORS[k];
  if (m.colors) for (const k in m.colors) C[k] = m.colors[k];
}
const mapById = id => CFG.MAPS.find(m => m.id === id) || CFG.MAPS[0];

/* ==================== buffs ==================== */
const BUFFS = [
  { id: 'rapid', color: '#8fd8ff', label: 'rapid' },
  { id: 'wide', color: '#ffa8d8', label: 'wide' },
  { id: 'swarm', color: '#c9a8ff', label: 'swarm' },
  { id: 'calm', color: '#9fe8c0', label: 'calm' },
];

// persistent wallet + buff levels
const wallet = {
  money: +store.get('netdrop_money', 0),
  levels: (() => {
    try { return JSON.parse(store.get('netdrop_buffs', '{}')) || {}; } catch (e) { return {}; }
  })(),
  best: +store.get('netdrop_best_caught', 0),   // highscore = most bugs caught in a run
  level(id) { return this.levels[id] | 0; },
  save() { store.set('netdrop_money', this.money); store.set('netdrop_buffs', JSON.stringify(this.levels)); },
  buy(id) {
    if (!CFG.BUFFS_ENABLED) return false;
    const lv = this.level(id);
    if (lv >= CFG.BUFF_MAX_LEVEL) return false;
    const cost = CFG.BUFF_COST[lv];
    if (this.money < cost) return false;
    this.money -= cost;
    this.levels[id] = lv + 1;
    this.save();
    return true;
  },
};

/* ==================== album ==================== */
// Every bug type ever caught, per map. Backs the album screen.
const album = {
  data: (() => {
    try { return JSON.parse(store.get('netdrop_album', '{}')) || {}; } catch (e) { return {}; }
  })(),
  has(mapId, type) {
    const m = this.data[mapId];
    return !!(m && m[type]);
  },
  add(mapId, type, variant) {
    const m = this.data[mapId] || (this.data[mapId] = {});
    const e = m[type] || (m[type] = { n: 0, shiny: false });
    e.n++;
    if (variant) e.shiny = true;
    if (variant === 'prismatic') e.prismatic = true;
    store.set('netdrop_album', JSON.stringify(this.data));
  },
  count(mapId) {
    const m = this.data[mapId] || {};
    return Object.keys(m).length;
  },
  entry(mapId, type) {
    return (this.data[mapId] || {})[type] || null;
  },
};

/* ==================== sound (synthesized, no assets) ==================== */
const Sound = (() => {
  let ac = null;
  let muted = store.get('netdrop_mute', '0') === '1';
  function acx() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
    if (ac && ac.state === 'suspended') ac.resume();
    return ac;
  }
  function tone(freq, dur, type, vol, slideTo, delay) {
    if (muted) return;
    const a = acx(); if (!a) return;
    const t0 = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.1, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(a.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880];
  return {
    toggle() { muted = !muted; store.set('netdrop_mute', muted ? '1' : '0'); if (!muted) tone(660, 0.12, 'sine', 0.08); return muted; },
    isMuted() { return muted; },
    whoosh(norm) { tone(620 - 260 * norm, 0.16, 'sawtooth', 0.035, 160); },
    snap() { tone(300, 0.07, 'triangle', 0.07, 110); },
    chime(caught) {
      const n = Math.min(4, 1 + Math.min(2, caught - 1));
      for (let i = 0; i < n; i++) tone(PENTA[(1 + i) % PENTA.length], 0.18, 'sine', 0.09, null, i * 0.05);
    },
    coin() { tone(1046, 0.09, 'square', 0.05); tone(1568, 0.16, 'square', 0.04, null, 0.07); },
    buff() { tone(660, 0.12, 'triangle', 0.08, 990); tone(990, 0.2, 'triangle', 0.06, 1320, 0.1); },
    tick() { tone(480, 0.05, 'sine', 0.045); },
    warn() { tone(220, 0.15, 'sawtooth', 0.05, 160); },
    thud() { tone(95, 0.2, 'sine', 0.22, 45); },
    bounce() { tone(520, 0.09, 'square', 0.05, 340); tone(260, 0.12, 'triangle', 0.04, 180, 0.04); },
    bell() { tone(880, 0.45, 'sine', 0.06, 440); },
    medal() { tone(784, 0.25, 'sine', 0.08); tone(1175, 0.35, 'sine', 0.06, null, 0.1); },
    buy() { tone(659, 0.1, 'sine', 0.07); tone(880, 0.18, 'sine', 0.06, null, 0.08); },
    deny() { tone(180, 0.15, 'square', 0.05, 120); },
  };
})();

/* ==================== game state ==================== */
const G = {
  mode: 'title',      // title | play | over | shop | album
  t: 0,
  score: 0, shown: 0,
  best: wallet.best,
  fieldScale: 0.72,
  bugs: [], parts: [], pops: [],
  net: null, cooldownT: 0,
  netFade: [],
  fieldScale: 0.72,
  camZoom: 1,
  elapsed: 0,
  energy: CFG.ENERGY_START,
  energyMax: CFG.ENERGY_MAX_START,
  energyLag: CFG.ENERGY_START,
  energyGhostT: 0, energyGhostActive: false,
  energyDelta: 0, energyDeltaT: 0,
  dangerT: 0,
  wave: 1, waveT: 0, spawnT: 0.5,
  caught: 0, caughtWave: 0, capSeen: 0,
  speedMult: 1,
  coinT: 7, buffT: 12,
  buffs: {},                 // active buffs: id -> time left
  runMoney: 0,
  landFx: null, nearFx: null,
  shakeT: 0, shakeAmp: 0,
  freeze: 0,
  overT: 0, overShown: 0,
  hintT: 0,
  shopRects: [],
  kbAnchor: { x: 500, y: 320 },
  kbGrow: false,
  mapId: store.get('netdrop_map', 'meadow'),
  map: null,
  albumMap: null,
  titleRects: [],
};
window.__ND_TEST = G; // TEMP test hook - remove before finishing

/* ==================== bugs ==================== */
// only regular bugs count against the cap - coin and buff bugs are free extras
function fieldCount() {
  let n = 0;
  for (const b of G.bugs) if (b.type !== 'coin' && !b.buff) n++;
  return n;
}

function pickType() {
  const cap = G.capSeen || 0;
  const I = CFG.INTRO_CAP;
  // the map's roster swaps some bugs for map-specific ones (e.g. stick bug instead of beetle)
  const R = (G.map && G.map.roster) || {};
  const id = k => R[k] || k;
  const pool = ['moth', 'butterfly'];
  if (cap >= I.fly) pool.push(id('fly'));
  if (cap >= I.bee) pool.push(id('bee'));
  if (cap >= I.beetle) pool.push(id('beetle'));
  if (cap >= I.grasshopper) pool.push(id('grasshopper'));
  // every bug in the pool is equally likely - no rarity weighting
  return pool[Math.floor(Math.random() * pool.length)];
}

function spawnOne(typeKey) {
  const key = typeKey || pickType();
  spawnBug(key, rand(F.l + 90, F.r - 90), rand(F.t + 90, F.b - 90));
}

function rollVariant(archetype) {
  if (archetype === 'evader') return null;         // coin / buff bugs are never shiny
  const r = Math.random();
  if (r < CFG.PRISMATIC_ODDS) return 'prismatic';
  if (r < CFG.PRISMATIC_ODDS + CFG.SHINY_ODDS) return 'shiny';
  return null;
}

function spawnBug(key, x, y) {
  // map variants can retune a bug's stats and colours (e.g. the night map)
  const v = (G.map && G.map.bugVariants && G.map.bugVariants[key]) || null;
  const t = (v && v.stats) ? Object.assign({}, CFG.BUGS[key], v.stats) : CFG.BUGS[key];
  const b = {
    type: key, r: t.r, pts: t.pts, buff: t.buff || null, stats: t, vc: v && v.colors || null,
    x, y, px: x, py: y,
    head: rand(0, TAU), heading: rand(0, TAU),
    phase: rand(0, TAU), flap: rand(0, TAU),     spawnT: 0, dead: false,
    life: Infinity, value: 0,
    tint: (t.archetype !== 'evader' && G.buffs.swarm > 0) ? '#c9a8ff' : null,
    variant: rollVariant(t.archetype),
  };
  if (key === 'coin') { b.life = CFG.COIN_LIFE; b.value = Math.round(rand(CFG.COIN_MIN, CFG.COIN_MAX)); }
  if (b.buff) b.life = CFG.BUFF_LIFE;
  switch (t.archetype) {
    case 'floater':
      b.ax = x; b.ay = y; b.t = rand(0, 10);
      b.p1 = rand(0, TAU); b.p2 = rand(0, TAU);
      b.A = rand(36, 50); b.B = rand(24, 38);
      b.w1 = rand(0.8, 1.2); b.w2 = rand(0.6, 0.95);
      break;
    case 'orbiter':
      b.ax = x; b.ay = y; b.ang = rand(0, TAU);
      b.R = rand(t.orbitMin || 40, t.orbitMax || 66); b.orbT = rand(0, 5);
      break;
    case 'zigzag':
      b.turnT = rand(0, t.turnEvery * 0.6); b.telT = 0; b.turnDir = 1;
      b.baseHeading = b.heading;
      b.turnAngle = rand(t.turnMin || 60, t.turnMax || 120) * Math.PI / 180;
      break;
    case 'dasher':
      b.dashState = 'hover'; b.hT = rand(0, t.hover * 0.6); b.telT = 0; b.dashT = 0;
      b.dashCount = 0; b.turnDir = 1;
      break;
    case 'tank':
      b.armorOpen = true; b.armorT = t.armorOpen;
      break;
    case 'evader':
      b.evT = rand(0.1, 0.4);
      break;
    case 'hopper':
      // cricket: a hop, then a clear pause; hops alternate left/right of a slowly turning heading
      b.hopState = 'rest'; b.hopT = rand(0.2, 0.6);
      b.heading = rand(0, TAU);
      b.hopBase = b.heading; b.hopDir = 1;
      break;
    case 'phaser':
      // ghost moth: visible, then fully gone, on a fixed cycle
      b.phT = rand(0, 1.5); b.phHidden = false; b.phVis = 1;
      b.ax = x; b.ay = y; b.pAng = rand(0, TAU); b.pR = rand(40, 70);
      break;
    case 'swinger': {
      // spider: hangs from a thread at the top, swings down to bite, then climbs back
      b.sx = clamp(x, F.l + 40, F.r - 40);
      b.thread = rand(60, 120);
      b.threadMin = 60;
      b.threadMax = (F.b - F.t) * rand(0.45, 0.95);   // how far this drop reaches - random each time
      b.swState = 'descend'; b.swT = 0;
      b.swAng = rand(-0.5, 0.5); b.swDir = Math.random() < 0.5 ? -1 : 1;
      break;
    }
  }
  G.bugs.push(b);
}

function keepInside(b, dt) {
  const m = b.r + 10;
  if (b.x < F.l + m || b.x > F.r - m || b.y < F.t + m || b.y > F.b - m) {
    const target = Math.atan2(CFG.FIELD_CY - b.y, CFG.FIELD_CX - b.x);
    b.heading += angDiff(b.heading, target) * Math.min(1, dt * 3);
    b.x = clamp(b.x, F.l + m, F.r - m);
    b.y = clamp(b.y, F.t + m, F.b - m);
    if (b.baseHeading !== undefined) b.baseHeading = b.heading;
  }
}

function clampAnchor(b, ampX, ampY) {
  b.ax = clamp(b.ax, F.l + ampX + 12, F.r - ampX - 12);
  b.ay = clamp(b.ay, F.t + ampY + 12, F.b - ampY - 12);
}

function updateBug(b, dt) {
  const t = b.stats || CFG.BUGS[b.type];
  const sm = G.speedMult;
  b.px = b.x; b.py = b.y;
  b.flap += dt * 14;
  b.spawnT = Math.min(1, b.spawnT + dt * 3);

  if (b.life !== Infinity) {
    b.life -= dt;
    if (b.life <= 0) { b.dead = true; }
  }

  switch (t.archetype) {
    case 'drifter': {
      b.phase += dt * 0.6;
      b.heading += Math.sin(b.phase * 1.7) * dt * 1.2;
      b.x += Math.cos(b.heading) * t.speed * sm * dt;
      b.y += Math.sin(b.heading) * t.speed * sm * dt;
      keepInside(b, dt);
      break;
    }
    case 'floater': {
      b.t += dt;
      b.ax += Math.cos(b.t * 0.3 + b.p2) * 10 * dt;
      b.ay += Math.sin(b.t * 0.27 + b.p1) * 10 * dt;
      clampAnchor(b, b.A, b.B);
      b.x = b.ax + b.A * Math.sin(b.t * b.w1 + b.p1);
      b.y = b.ay + b.B * Math.sin(b.t * b.w2 + b.p2);
      break;
    }
    case 'orbiter': {
      // figure-8: a Lissajous curve (1:2), paced by speed so it flies at a steady pace
      b.ang += (t.speed * sm) / (b.R * 1.6) * dt;
      b.orbT += dt;
      b.ax += Math.cos(b.orbT * 0.5) * 14 * dt;
      b.ay += Math.sin(b.orbT * 0.4) * 14 * dt;
      clampAnchor(b, b.R, b.R * 0.7);
      b.x = b.ax + Math.sin(b.ang) * b.R;
      b.y = b.ay + Math.sin(b.ang * 2) * b.R * 0.6;
      break;
    }
    case 'zigzag': {
      // straight run, then a small turn: the two directions differ by only a few dozen degrees
      if (b.telT > 0) {
        b.telT -= dt;
        b.x += Math.cos(b.heading) * t.speed * sm * 0.4 * dt;
        b.y += Math.sin(b.heading) * t.speed * sm * 0.4 * dt;
        if (b.telT <= 0) { b.heading = b.baseHeading + b.turnDir * b.turnAngle; b.turnT = 0; }
      } else {
        b.turnT += dt;
        b.x += Math.cos(b.heading) * t.speed * sm * dt;
        b.y += Math.sin(b.heading) * t.speed * sm * dt;
        if (b.turnT >= t.turnEvery) { b.telT = t.telegraph; b.turnDir = -b.turnDir; }
      }
      keepInside(b, dt);
      break;
    }
    case 'tank': {
      // the shell no longer slows it down; it opens in a telegraphed window
      const spd = t.speed;
      b.x += Math.cos(b.heading) * spd * sm * dt;
      b.y += Math.sin(b.heading) * spd * sm * dt;
      if (b.x < F.l + b.r) { b.x = F.l + b.r; b.heading = Math.PI - b.heading; }
      if (b.x > F.r - b.r) { b.x = F.r - b.r; b.heading = Math.PI - b.heading; }
      if (b.y < F.t + b.r) { b.y = F.t + b.r; b.heading = -b.heading; }
      if (b.y > F.b - b.r) { b.y = F.b - b.r; b.heading = -b.heading; }
      // armored tank (beetle): the shell is mostly shut; it opens in a telegraphed window
      if (t.armorClosed) {
        b.armorT -= dt;
        if (b.armorT <= 0) {
          b.armorOpen = !b.armorOpen;
          b.armorT = b.armorOpen ? t.armorOpen : t.armorClosed;
        }
      }
      break;
    }
    case 'dasher': {
      if (b.dashState === 'hover') {
        b.hT += dt;
        b.heading += Math.sin(b.hT * 2) * dt * 0.5;
        b.x += Math.cos(b.heading) * t.speed * sm * dt;
        b.y += Math.sin(b.heading) * t.speed * sm * dt;
        keepInside(b, dt);
        if (b.hT >= t.hover) { b.dashState = 'tele'; b.telT = t.telegraph; }
      } else if (b.dashState === 'tele') {
        b.telT -= dt;
        if (b.telT <= 0) { b.dashState = 'dash'; b.dashT = t.dashTime; }
      } else {
        b.dashT -= dt;
        b.x += Math.cos(b.heading) * t.dash * sm * dt;
        b.y += Math.sin(b.heading) * t.dash * sm * dt;
        if (b.x < F.l + b.r || b.x > F.r - b.r) b.heading = Math.PI - b.heading;
        if (b.y < F.t + b.r || b.y > F.b - b.r) b.heading = -b.heading;
        b.x = clamp(b.x, F.l + b.r, F.r - b.r);
        b.y = clamp(b.y, F.t + b.r, F.b - b.r);
        if (b.dashT <= 0) { b.dashState = 'hover'; b.hT = 0; b.dashCount = (b.dashCount || 0) + 1; b.heading += b.turnDir * 0.9; }
      }
      break;
    }
    case 'evader': {
      // fast, bouncy and hard to hit - but it never dodges your net, so a good drop always lands
      b.x += Math.cos(b.heading) * t.speed * dt;
      b.y += Math.sin(b.heading) * t.speed * dt;
      // deterministic wall bounce keeps the path readable
      const m = b.r + 8;
      if (b.x < F.l + m) { b.x = F.l + m; b.heading = Math.PI - b.heading; }
      if (b.x > F.r - m) { b.x = F.r - m; b.heading = Math.PI - b.heading; }
      if (b.y < F.t + m) { b.y = F.t + m; b.heading = -b.heading; }
      if (b.y > F.b - m) { b.y = F.b - m; b.heading = -b.heading; }
      break;
    }
    case 'hopper': {
      // cricket: leap, land, sit still for a beat, leap again.
      // Each hop alternates left/right of a base heading that slowly turns, so the
      // path is a readable zig-zag instead of a random jump.
      b.hopT -= dt;
      if (b.hopT <= 0) {
        if (b.hopState === 'rest') {
          b.hopState = 'hop'; b.hopT = t.hopTime;
          b.hopBase += 0.35;                              // the pattern slowly rotates
          b.heading = b.hopBase + b.hopDir * 0.7;          // ~40° to either side
          b.hopDir = -b.hopDir;
        } else {
          b.hopState = 'rest'; b.hopT = t.restTime;
        }
      }
      if (b.hopState === 'hop') {
        b.x += Math.cos(b.heading) * t.speed * 2.4 * sm * dt;
        b.y += Math.sin(b.heading) * t.speed * 2.4 * sm * dt;
        keepInside(b, dt);
      }
      break;
    }
    case 'phaser': {
      // ghost moth: drifts on a smooth loop; solid, then faded to a barely-there outline
      b.phT += dt;
      if (b.phHidden && b.phT >= t.phaseOff) { b.phHidden = false; b.phT = 0; }
      else if (!b.phHidden && b.phT >= t.phaseOn) { b.phHidden = true; b.phT = 0; }
      // smooth fade instead of a hard cut
      const visTarget = b.phHidden ? 0.05 : 1;
      b.phVis += (visTarget - b.phVis) * Math.min(1, dt * 3.5);
      b.pAng += dt * 0.9;
      b.pR += Math.sin(b.pAng * 1.7) * 8 * dt;
      b.pR = clamp(b.pR, 36, 80);
      b.ax += Math.cos(b.pAng * 0.6) * 12 * dt;
      b.ay += Math.sin(b.pAng * 0.5) * 10 * dt;
      clampAnchor(b, b.pR, b.pR);
      b.x = b.ax + Math.cos(b.pAng) * b.pR;
      b.y = b.ay + Math.sin(b.pAng) * b.pR;
      break;
    }
    case 'swinger': {
      // spider: drop on a thread, hang, climb back, re-drop elsewhere
      b.swT += dt;
      if (b.swState === 'descend') {
        b.thread += 190 * dt;
        if (b.thread >= b.threadMax) { b.thread = b.threadMax; b.swState = 'sway'; b.swT = 0; }
      } else if (b.swState === 'sway') {
        // hangs at the bottom for a beat (1.5x longer than before), then climbs back up
        if (b.swT > 1.35) { b.swState = 'ascend'; b.swT = 0; }
      } else {
        b.thread -= 260 * dt;
        if (b.thread <= b.threadMin) {
          // back at the top: re-drop somewhere else, at a new random depth
          b.thread = b.threadMin;
          b.sx = clamp(rand(F.l + 60, F.r - 60), F.l + 40, F.r - 40);
          b.threadMax = (F.b - F.t) * rand(0.45, 0.95);
          b.swState = 'descend'; b.swT = 0;
        }
      }
      // hangs straight down: it only moves up and down, never left or right
      b.x = b.sx;
      b.y = F.t + 6 + b.thread;
      break;
    }
  }
  const vx = b.x - b.px, vy = b.y - b.py;
  if (Math.abs(vx) + Math.abs(vy) > 1e-4) b.head = Math.atan2(vy, vx);
  if (t.archetype === 'swinger') b.head = 0;   // the spider hangs upright, its thread pointing up
}

/* ==================== net ==================== */
const maxSize = () => CFG.RECT_MAX + (G.buffs.wide > 0 ? CFG.BUFF_WIDE_BONUS : 0);
const delayMult = () => G.buffs.rapid > 0 ? CFG.BUFF_RAPID_DELAY : 1;

// colour of the most recently active buff (for net / energy tinting)
// Each buff tints only what it actually changes:
//   rapid / wide -> the net (drop speed, max size)
//   calm         -> the energy bar (drain mostly reduced)
//   swarm        -> neither; it tints the bugs it spawns instead
const BUFF_TINT_FALLBACK = { rapid: '#8fd8ff', wide: '#ffa8d8', swarm: '#c9a8ff', calm: '#9fe8c0' };
function netBuffTint() {
  let best = null, bestT = 0;
  for (const id of ['rapid', 'wide']) {
    if (G.buffs[id] > bestT) { bestT = G.buffs[id]; best = id; }
  }
  return best ? BUFF_TINT_FALLBACK[best] : null;
}
function energyBuffTint() {
  return G.buffs.calm > 0 ? BUFF_TINT_FALLBACK.calm : null;
}

const halfDiag = n => Math.hypot(n.w, n.h) / 2;
const sizeNorm = n => {
  const hmin = Math.SQRT2 * CFG.RECT_MIN / 2, hmax = Math.SQRT2 * maxSize() / 2;
  return clamp((halfDiag(n) - hmin) / (hmax - hmin), 0, 1);
};
const delayFor = norm => (CFG.DELAY_MIN + (CFG.DELAY_MAX - CFG.DELAY_MIN) * norm) * delayMult();

function clampCorner(ax, ay, bx, by) {
  const M = maxSize();
  const L = Math.max(F.l + 4, ax - M);
  const R = Math.min(F.r - 4, ax + M);
  const T = Math.max(F.t + 4, ay - M);
  const B = Math.min(F.b - 4, ay + M);
  return { x: clamp(bx, L, R), y: clamp(by, T, B) };
}

// Rebuild left/top/right/bottom, w/h and center from corners A and B.
function fitNet(n) {
  n.left = Math.min(n.x1, n.x2); n.right = Math.max(n.x1, n.x2);
  n.top = Math.min(n.y1, n.y2); n.bottom = Math.max(n.y1, n.y2);
  n.w = n.right - n.left; n.h = n.bottom - n.top;
  n.cx = (n.left + n.right) / 2; n.cy = (n.top + n.bottom) / 2;
}

function beginNet(x, y, src) {
  if (G.mode !== 'play' || G.cooldownT > 0 || G.net) return;
  const n = {
    state: 'sizing', src, x1: x, y1: y, x2: x, y2: y,
    t: 0, landT: 0, judged: false, caught: 0,
    nearMissOnly: false,
  };
  fitNet(n);
  G.net = n;
}

function sizeNet(px, py) {
  const n = G.net;
  if (!n || n.state !== 'sizing') return;
  const p = clampCorner(n.x1, n.y1, px, py);
  n.x2 = p.x; n.y2 = p.y;
  fitNet(n);
}

function releaseNet() {
  const n = G.net;
  if (!n || n.state !== 'sizing') return;
  if (Math.min(n.w, n.h) < CFG.RECT_MIN) { G.net = null; return; }
  n.state = 'dropping';
  n.t = 0;
  const norm = sizeNorm(n);
  n.landT = delayFor(norm);
  Sound.whoosh(norm);
}

function applyBuff(id) {
  if (!CFG.BUFFS_ENABLED) return;
  const lv = wallet.level(id);
  const dur = CFG.BUFF_DURATION + CFG.BUFF_DURATION_PER_LEVEL * Math.max(0, lv - 1);
  G.buffs[id] = Math.max(G.buffs[id] || 0, dur);
  const cfg = BUFFS.find(x => x.id === id);
  const col = cfg ? cfg.color : C.good;
  popText(CFG.BASE_W / 2, 120, '', col);
  burst(G.net ? G.net.cx : CFG.BASE_W / 2, G.net ? G.net.cy : 320, col, 22);
  Sound.buff();
}

function judge(n) {
  let caught = 0, nearMiss = false, sum = 0, clang = 0, variantCaught = null;
  let coinCaught = false, buffCaught = null;
  const hits = [];
  const halfW = n.w / 2, halfH = n.h / 2;
  for (const b of G.bugs) {
    if (b.dead) continue;
    const dx = b.x - n.cx, dy = b.y - n.cy;
    const ex = Math.abs(dx) - halfW, ey = Math.abs(dy) - halfH; // gap to the nearest edge (<=0 = inside)
    const pad = b.r * CFG.CATCH_FUDGE;
    if (ex <= pad && ey <= pad) {
      // beetle with its shell shut: the net bounces off, nothing is caught
      if (b.type === 'beetle' && !b.armorOpen) {
        clang++;
        burst(b.x, b.y, '#cfd6dd', 10);
        continue;
      }
      caught++;
      b.dead = true;
      if (b.type !== 'coin') album.add((G.map || CFG.MAPS[0]).id, b.type, b.variant);
      if (b.type === 'coin') {
        coinCaught = true;
        G.runMoney += b.value;
        addEnergy(G.energyMax * CFG.ENERGY_PICKUP_FRAC);
        burst(b.x, b.y, C.coin, 14);
        popText(b.x, b.y - 18, '+' + b.value, C.coin);
        Sound.coin();
      } else if (b.buff) {
        buffCaught = b.buff;
        applyBuff(b.buff);
        addEnergy(G.energyMax * CFG.ENERGY_PICKUP_FRAC);
        popText(b.x, b.y - 18, '+' + Math.round(CFG.ENERGY_PICKUP_FRAC * 100), BUFFS.find(x => x.id === b.buff).color);
      } else {
        sum += b.pts;
        hits.push({ x: b.x, y: b.y, pts: b.pts, variant: b.variant });
        if (b.variant && (!variantCaught || b.variant === 'prismatic')) variantCaught = b.variant;
        burst(b.x, b.y, C.great, 12);
      }
    } else if (Math.hypot(Math.max(0, ex), Math.max(0, ey)) <= CFG.NEAR_MISS_MARGIN) {
      nearMiss = true;
    }
  }

  if (caught > 0) {
    G.bugs = G.bugs.filter(b => !b.dead);
    G.caught += caught;
    G.caughtWave += caught;
    const multi = multiMult(caught);
    G.score += caught;   // score = number of bugs caught
    // energy refills on catches: exactly the bugs' total points x the multi-catch multiplier
    const gain = sum * multi;
    for (const h of hits) {
      popText(h.x, h.y - 18, '+' + Math.round(h.pts * multi), C.great);
    }
    addEnergy(gain);
    if (variantCaught) {
      // shiny / prismatic bug: the whole bar refills at once
      addEnergy(G.energyMax);
      const prism = variantCaught === 'prismatic';
      popText(n.cx, n.cy - 66, prism ? 'PRISMATIC!' : 'SHINY!', prism ? '#c8f0ff' : '#ffe9a3');
      Sound.chime(4);
    }
    n.caught = caught;
    // land ring colour: gold for a normal catch, otherwise the colour of what was caught
    let landColor = C.great;
    if (!hits.length) {
      if (buffCaught) landColor = BUFF_TINT_FALLBACK[buffCaught] || C.good;
      else if (coinCaught) landColor = C.coin;
    }
    G.landFx = { x: n.cx, y: n.cy, w: n.w, h: n.h, t: 0, color: landColor };
    if (sum > 0) {
      Sound.snap();
      Sound.chime(caught);
      if (caught >= 3) G.freeze = 0.05;
    }
    if (caught > 1) popMult(n.cx, n.cy - 46, '×' + multi.toFixed(1));
  } else {
    // nothing caught (whether it was a shut beetle shell, a near miss, or a clean miss):
    // always the same penalty - 10% of the bar's current maximum
    if (clang > 0) {
      G.shakeT = 0.12; G.shakeAmp = 2.5;
      popText(n.cx, n.cy, '×', '#cfd6dd');
      Sound.bounce();
    } else if (nearMiss) {
      G.shakeT = 0.1; G.shakeAmp = 2;
      G.nearFx = { x: n.cx, y: n.cy, w: n.w, h: n.h, t: 0 };
      Sound.tick();
    } else {
      G.shakeT = 0.15; G.shakeAmp = 3;
      Sound.thud();
    }
    const before = G.energy;
    G.energy -= G.energyMax * CFG.MISS_PENALTY_FRAC;
    startEnergyGhost(before);
    if (G.energy <= 0) { G.energy = 0; endGame(); }
  }
  n.judged = true;
}

function updateNet(dt) {
  if (!G.net) return;
  const n = G.net;
  if (n.state === 'dropping') {
    n.t += dt;
    if (!n.judged && n.t >= n.landT) {
      judge(n);
      // the catch is resolved: let the player start the next net right away.
      // the old net keeps fading out on its own.
      G.netFade.push(n);
      G.net = null;
      G.cooldownT = CFG.COOLDOWN;
      return;
    }
  }
}

/* ==================== fx ==================== */
function burst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = rand(0, TAU), s = rand(40, 170);
    G.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: rand(0.25, 0.5), color, r: rand(1.5, 3.5) });
  }
}
function popText(x, y, txt, color) {
  G.pops.push({ x, y, txt, color, t: 0, life: 0.75 });
}
// the multi-catch multiplier gets its own loud, colour-cycling style
function popMult(x, y, txt) {
  G.pops.push({ x, y, txt, style: 'multi', t: 0, life: 1.0 });
}

/* ================== spawn director ================== */
function updateSpawn(dt) {
  const w = G.wave;
  G.speedMult = Math.min(CFG.SPEED_MAX, 1 + CFG.SPEED_RAMP * (w - 1) + CFG.SCORE_SPEED * G.score);
  // Each cap step costs one more catch than the last: +1 (total 1), +2 (total 3), +3 (total 6) ...
  // so cap = 2 + the largest n with step * n(n+1)/2 <= caught.
  const step = CFG.BUG_CAP_STEP;
  let lvl = 0;
  if (step > 0) lvl = Math.floor((Math.sqrt(1 + 8 * G.caught / step) - 1) / 2);
  const capRaw = Math.min(CFG.BUG_CAP_MAX, CFG.BUG_CAP_BASE + lvl);
  let cap = Math.floor(capRaw);
  if (G.buffs.swarm > 0) cap = Math.min(CFG.BUG_CAP_MAX, Math.round(cap * CFG.BUFF_SWARM_CAP));
  // spawn speed is proportional to the cap (sub-linear): the bigger the field,
  // the faster bugs come back - but with diminishing returns, so late game
  // (cap near BUG_CAP_MAX) doesn't flood the field.
  // Two limits, ANDed - the slower one wins:
  //   cap limit  : a bigger field refills faster (sub-linear)
  //   time limit : starts strict and eases down as the run goes on
  // Because the cap climbs fast, the time limit is what keeps the early game calm.
  const timeLimit = Math.max(CFG.SPAWN_MIN, CFG.SPAWN_MIN_START - CFG.SPAWN_MIN_RAMP * G.elapsed);
  const capLimit = CFG.SPAWN_BASE * Math.pow(CFG.BUG_CAP_BASE / Math.max(1, cap), CFG.SPAWN_CAP_EXP);
  const interval = Math.max(timeLimit, capLimit)
    * (G.buffs.swarm > 0 ? CFG.BUFF_SWARM_SPAWN : 1);
  G.bugCapNow = cap;
  G.capSeen = Math.max(G.capSeen || 0, cap);
  G.spawnT -= dt;
  // don't leave the meadow empty: if there's little to catch, spawn right away
  if (fieldCount() <= 1) G.spawnT = Math.min(G.spawnT, 0);
  if (G.spawnT <= 0 && fieldCount() < cap) { spawnOne(); G.spawnT = interval; }

  G.waveT += dt;
  if (G.waveT >= CFG.WAVE_SECONDS) {
    G.waveT = 0; G.wave++;
    G.caughtWave = Math.floor(G.caughtWave * CFG.CATCH_CARRY);   // keep some credit into the next wave
    Sound.bell();
  }

  // special bugs: separate timers, so coin and buff spawns never delay each other
  G.coinT -= dt;
  if (G.coinT <= 0) {
    spawnBug('coin', rand(F.l + 80, F.r - 80), rand(F.t + 80, F.b - 80));
    G.coinN = (G.coinN || 0) + 1;
    G.coinT = G.coinN === 1 ? CFG.COIN_SPAWN_SECOND : rand(CFG.COIN_SPAWN_MIN, CFG.COIN_SPAWN_MAX);
  }
  if (CFG.BUFFS_ENABLED) {
    G.buffT -= dt;
    if (G.buffT <= 0) {
      const unlocked = G.capSeen > CFG.BUFF_EARLY_CAP ? BUFFS.filter(x => wallet.level(x.id) > 0) : [];
      if (unlocked.length > 0) {
        const pickB = unlocked[(Math.random() * unlocked.length) | 0];
        spawnBug('buff_' + pickB.id, rand(F.l + 80, F.r - 80), rand(F.t + 80, F.b - 80));
      }
      G.buffT = rand(CFG.BUFF_SPAWN_MIN, CFG.BUFF_SPAWN_MAX);
    }
  }
}

/* ==================== energy ==================== */
// Ghost trailing bar: on a sudden change, the ghost keeps the OLD value,
// holds for a beat, then quickly falls to the current value.
function startEnergyGhost(oldValue) {
  G.energyLag = oldValue;
  G.energyGhostT = 0.18;     // hold the old value briefly
  G.energyGhostActive = true;
}

function addEnergy(amount) {
  const before = G.energy;
  G.energy = Math.min(G.energyMax, G.energy + amount);
  const gained = G.energy - before;
  if (gained > 0.005) {
    G.energyDelta = gained; G.energyDeltaT = 1;
    startEnergyGhost(before);
  }
}

// Runs every frame so the ghost always settles, even while calm slows the drain.
function updateEnergyLag(dt) {
  if (!G.energyGhostActive) {
    G.energyLag = G.energy;            // normal draining never shows a ghost
    return;
  }
  if (G.energyGhostT > 0) {
    G.energyGhostT -= dt;              // hold at the old value
  } else {
    G.energyLag += (G.energy - G.energyLag) * Math.min(1, dt * 12);
    if (Math.abs(G.energyLag - G.energy) < 0.4) {
      G.energyLag = G.energy;
      G.energyGhostActive = false;
    }
  }
  if (G.energyDeltaT > 0) G.energyDeltaT = Math.max(0, G.energyDeltaT - dt * 1.4);
}

function updateEnergy(dt) {
  // the bar's ceiling grows over the run
  G.energyMax = Math.min(CFG.ENERGY_MAX, CFG.ENERGY_MAX_START + CFG.ENERGY_MAX_GROWTH * G.elapsed);
  if (G.energy > G.energyMax) G.energy = G.energyMax;
  const calm = G.buffs.calm > 0;           // calm buff: only 20% of the normal drain
  // drain grows with time AND with how many bugs were caught (late game gets tighter)
  const drain = (CFG.DRAIN_BASE + CFG.DRAIN_RAMP * G.elapsed + CFG.DRAIN_PER_CATCH * G.caught)
    * (calm ? CFG.BUFF_CALM_DRAIN : 1);
  G.energy -= drain * dt;
  if (G.energy <= 0) {
    G.energy = 0;
    endGame();
    return;
  }
  if (G.energy < 25) {
    G.dangerT += dt;
    if (G.dangerT > 1.0) { G.dangerT = 0; Sound.warn(); }
  } else {
    G.dangerT = 0;
  }
}

/* ==================== flow ==================== */
function startGame() {
  G.mode = 'play';
  applyMap(mapById(G.mapId));
  G.score = 0; G.shown = 0;
  G.bugs = []; G.parts = []; G.pops = [];
  G.net = null; G.cooldownT = 0;
  G.netFade = [];
  G.fieldScale = CFG.FIELD_START; fitField(G.fieldScale);
  G.camZoom = camTargetFor(G.fieldScale);
  G.elapsed = 0;
  G.energyMax = CFG.ENERGY_MAX_START;
  G.energy = Math.min(CFG.ENERGY_START, G.energyMax);
  G.energyLag = G.energy;
  G.energyGhostT = 0; G.energyGhostActive = false;
  G.energyDelta = 0; G.energyDeltaT = 0;
  G.dangerT = 0;
  G.wave = 1; G.waveT = 0; G.spawnT = 0.5;
  G.caught = 0;
  G.caughtWave = 0;
  G.capSeen = 0;
  G.speedMult = 1;
  G.coinT = CFG.COIN_SPAWN_FIRST; G.coinN = 0; G.buffT = 12;
  G.buffs = {};
  G.runMoney = 0;
  G.landFx = null; G.nearFx = null;
  G.shakeT = 0; G.freeze = 0;
  G.overT = 0; G.overShown = 0;
  G.hintT = store.get('netdrop_played', '0') === '1' ? 0 : 3;
  store.set('netdrop_played', '1');
  G.kbAnchor = { x: 500, y: 320 };
  G.kbGrow = false;
}

function endGame() {
  G.mode = 'over';
  G.overT = 0;
  G.overShown = 0;
  const survival = Math.floor(G.elapsed * CFG.SURVIVAL_MONEY_PER_SEC);
  G.lastSurvival = survival;
  G.lastMoney = G.runMoney;
  G.prevBest = G.best;
  wallet.money += G.runMoney + survival;
  wallet.save();
  if (G.score > G.best) {
    G.best = G.score;
    wallet.best = G.score;
    store.set('netdrop_best_caught', G.best);
    Sound.medal();
  }
}

function openShop(from) { G.shopFrom = from || 'title'; G.mode = 'shop'; }

/* ==================== update ==================== */
function update(dt) {
  G.t += dt;
  G.shown += (G.score - G.shown) * Math.min(1, dt * 9);
  if (Math.abs(G.score - G.shown) < 0.6) G.shown = G.score;

  for (const p of G.parts) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 0.92; p.vy *= 0.92;
  }
  G.parts = G.parts.filter(p => p.t < p.life);
  for (const p of G.pops) { p.t += dt; p.y -= 26 * dt; }
  G.pops = G.pops.filter(p => p.t < p.life);
  if (G.landFx) { G.landFx.t += dt; if (G.landFx.t > 0.5) G.landFx = null; }
  for (const n of G.netFade) n.t += dt;
  G.netFade = G.netFade.filter(n => n.t < n.landT + 0.3);
  if (G.nearFx) { G.nearFx.t += dt; if (G.nearFx.t > 0.4) G.nearFx = null; }
  if (G.shakeT > 0) G.shakeT -= dt;

  if (G.mode === 'over') {
    G.overT += dt;
    G.overShown += (G.score - G.overShown) * Math.min(1, dt * 6);
    if (G.overT > 0.4 && Math.abs(G.score - G.overShown) < 1) G.overShown = G.score;
    return;
  }
  if (G.mode === 'title' || G.mode === 'shop' || G.mode === 'album') {
    // preview matches the first frame of a run, so starting never pops the field
    fitField(CFG.FIELD_START);
    G.camZoom = camTargetFor(CFG.FIELD_START);
    if (G.bugs.length < 7) spawnBug('butterfly', rand(F.l + 80, F.r - 80), rand(F.t + 80, F.b - 80));
    for (const b of G.bugs) updateBug(b, dt);
    G.bugs = G.bugs.filter(b => !b.dead);
    return;
  }

  /* play */
  G.elapsed += dt;
  G.fieldScale = Math.min(CFG.FIELD_MAX_SCALE, CFG.FIELD_START + G.elapsed * CFG.FIELD_GROWTH);
  fitField(G.fieldScale);
  // Camera: the field's on-screen size is pinned, so growing the field zooms the camera out
  // instead of making the meadow fill more of the frame. FIELD_VIEW_MAX is only a hard cap.
  const targetZoom = camTargetFor(G.fieldScale);
  G.camZoom += (targetZoom - G.camZoom) * Math.min(1, dt * 3);
  if (Math.abs(targetZoom - G.camZoom) < 0.0005) G.camZoom = targetZoom;

  if (G.hintT > 0) G.hintT -= dt;
  if (G.cooldownT > 0) G.cooldownT -= dt;
  for (const id in G.buffs) { G.buffs[id] -= dt; if (G.buffs[id] <= 0) delete G.buffs[id]; }

  updateSpawn(dt);
  for (const b of G.bugs) updateBug(b, dt);
  G.bugs = G.bugs.filter(b => !b.dead);
  updateNet(dt);
  updateEnergy(dt);
  updateEnergyLag(dt);

  // keyboard sizing growth: corner B slides away from the fixed corner A
  if (G.net && G.net.state === 'sizing' && G.net.src === 'kb' && G.kbGrow) {
    const n = G.net;
    const v = dt * maxSize() / 0.8;
    const sx = n.x1 + v < F.r - 4 ? 1 : -1;
    const sy = n.y1 + v < F.b - 4 ? 1 : -1;
    const p = clampCorner(n.x1, n.y1, n.x2 + sx * v, n.y2 + sy * v);
    n.x2 = p.x; n.y2 = p.y;
    fitNet(n);
  }
}

/* ==================== drawing: field ==================== */
function roundRect(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFlower(x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((x + y) * 0.01);
  ctx.fillStyle = C.flower;
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.55, r * 0.38, a, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = C.flowerIn;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.33, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawField() {
  const w = F.r - F.l, h = F.b - F.t;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  roundRect(F.l - 10, F.t + 10, w + 20, h, 90);
  ctx.fill();

  ctx.fillStyle = C.field;
  roundRect(F.l - 10, F.t, w + 20, h, 90);
  ctx.fill();

  ctx.strokeStyle = C.fieldEdge;
  ctx.lineWidth = 6;
  roundRect(F.l + 2, F.t + 12, w - 4, h - 24, 80);
  ctx.stroke();

  const cx = CFG.FIELD_CX, cy = CFG.FIELD_CY;
  const flowers = [
    [F.l + 30, F.t + 30], [F.r - 30, F.t + 40],
    [F.l + 40, F.b - 32], [F.r - 34, F.b - 34],
    [F.l + 150, F.t + 14], [F.r - 140, F.b - 14],
    [F.l + 20, F.t + 200], [F.r - 16, F.t + 240],
    [F.l + 18, F.b - 220], [F.r - 18, F.b - 180],
    [cx, F.t + 18], [cx, F.b - 18],
  ];
  for (let i = 0; i < flowers.length; i++) drawFlower(flowers[i][0], flowers[i][1], i % 3 === 0 ? 15 : 11);
}

/* ==================== drawing: bugs ==================== */
function drawWings(b, flap, col1, col2) {
  // hinge at the wing root; flap sweeps symmetrically around a nearly neutral
  // pose (a positive-only sweep pushed both wings backwards) and tilts the
  // wing laterally instead of swinging it behind the body
  const sweep = (flap - 0.55) * 0.5;
  const tilt = 0.85 + 0.15 * clamp((flap - 0.2) / 0.7, 0, 1);
  const wing = (side, len, wid, color, alpha) => {
    ctx.save();
    ctx.translate(b.r * 0.08, side * b.r * 0.06);
    ctx.rotate(side * (0.1 + sweep));
    ctx.scale(1, tilt);
    ctx.globalAlpha *= alpha == null ? 0.92 : alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, side * b.r * 0.58, len, wid, side * 0.35, 0, TAU);
    ctx.fill();
    ctx.restore();
  };
  wing(-1, b.r * 0.95, b.r * 0.55, col1);
  wing(1, b.r * 0.95, b.r * 0.55, col2 || col1);
}

function drawBug(b) {
  const fading = b.life !== Infinity && b.life < 1.2 ? clamp(b.life / 1.2, 0.15, 1) : 1;
  const s = (0.6 + b.spawnT * 0.4) * (b.life !== Infinity ? 1 + Math.sin(G.t * 8) * 0.05 : 1);
  ctx.save();
  ctx.globalAlpha = fading * (b.phVis === undefined ? 1 : b.phVis);
  ctx.translate(b.x, b.y);
  ctx.rotate(b.head);
  ctx.scale(s, s);

  // shadow (no shadow for the stick bug - it's the camouflaged type - and none while the ghost moth fades)
  if ((b.phVis === undefined || b.phVis > 0.3) && b.type !== 'stick') {
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    ctx.beginPath();
    ctx.ellipse(2, 4, b.r * 1.05, b.r * 0.9, 0, 0, TAU);
    ctx.fill();
  }

  // map variant: a soft glow marks bugs whose stats were retuned by the active map

  // moth and fly flap slower - a fast wide cycle reads as jitter at their size
  const flapRate = (b.type === 'moth' || b.type === 'fly') ? 0.55 : 1;
  const flap = 0.6 + Math.sin(b.flap * flapRate) * 0.22;

  // shiny / prismatic variant: a pulsing halo and orbiting sparkles
  if (b.variant) {
    const prism = b.variant === 'prismatic';
    ctx.save();
    ctx.globalAlpha = 0.55 + Math.sin(G.t * 7 + b.phase) * 0.25;
    if (prism) {
      // rainbow ring: sweep the hue around the circle
      const grad = ctx.createLinearGradient(-b.r - 6, -b.r - 6, b.r + 6, b.r + 6);
      grad.addColorStop(0, '#ff9ad5'); grad.addColorStop(0.33, '#ffe9a3');
      grad.addColorStop(0.66, '#9ff5c8'); grad.addColorStop(1, '#a8c8ff');
      ctx.strokeStyle = grad;
    } else {
      ctx.strokeStyle = '#ffe9a3';
    }
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, b.r + 6, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = prism ? '#e6f6ff' : '#fff7d6';
    for (let i = 0; i < 3; i++) {
      const a = G.t * 2.2 + i * TAU / 3 + b.phase;
      const rr = b.r + 8;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, 1.8, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  switch (b.type) {
    case 'moth':
      drawWings(b, flap, b.vc ? b.vc.wing : '#e9e0c4');
      ctx.fillStyle = b.vc ? b.vc.body : '#f3ecd6';
      ctx.beginPath(); ctx.ellipse(0, 0, b.r * 0.85, b.r * 0.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = b.vc ? b.vc.accent : '#8a7f5f';
      ctx.beginPath(); ctx.ellipse(2, 0, b.r * 0.45, b.r * 0.28, 0, 0, TAU); ctx.fill();
      break;
    case 'butterfly': {
      // four wings hinged at the body: they foreshorten side-on as they flap,
      // and the hindwing trails the forewing by a phase offset
      const wc = b.vc ? b.vc.wing : '#f4f6f2';
      ctx.fillStyle = wc;
      // slow, shallow flap for the butterfly - a wide fast cycle reads as jitter
      const fl = b.flap * 0.5;
      const fw = 0.72 + 0.28 * Math.abs(Math.sin(fl));
      const hw = 0.72 + 0.28 * Math.abs(Math.sin(fl - 0.6));
      for (const side of [-1, 1]) {
        // forewing
        ctx.save();
        ctx.translate(b.r * 0.12, side * b.r * 0.1);
        ctx.scale(0.4 + 0.6 * fw, 1);
        ctx.beginPath(); ctx.ellipse(b.r * 0.08, side * b.r * 0.45, b.r * 0.6, b.r * 0.44, side * 0.25, 0, TAU); ctx.fill();
        ctx.restore();
        // hindwing, hinged further back and flapping slightly behind
        ctx.save();
        ctx.translate(-b.r * 0.18, side * b.r * 0.1);
        ctx.scale(0.4 + 0.6 * hw, 1);
        ctx.beginPath(); ctx.ellipse(-b.r * 0.18, side * b.r * 0.42, b.r * 0.52, b.r * 0.38, -side * 0.3, 0, TAU); ctx.fill();
        ctx.restore();
      }
      // body along the heading
      ctx.fillStyle = b.vc ? b.vc.body : '#3a3a2f';
      ctx.beginPath(); ctx.ellipse(-b.r * 0.05, 0, b.r * 0.34, b.r * 0.13, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(b.r * 0.28, 0, b.r * 0.12, 0, TAU); ctx.fill();
      // antennae: thin lines growing from the head, curving forward - always attached to the body
      ctx.strokeStyle = b.vc ? b.vc.body : '#3a3a2f'; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(b.r * 0.34, side * b.r * 0.04);
        ctx.quadraticCurveTo(b.r * 0.62, side * b.r * 0.28, b.r * 0.88, side * b.r * 0.38);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(b.r * 0.88, side * b.r * 0.38, b.r * 0.07, 0, TAU); ctx.fill();
      }
      break;
    }
    case 'fly':
      drawWings(b, flap, '#dfe8ef', '#dfe8ef');
      ctx.fillStyle = '#8d939b';
      ctx.beginPath(); ctx.ellipse(-1, 0, b.r * 0.8, b.r * 0.55, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4c535b';
      ctx.beginPath(); ctx.arc(b.r * 0.6, -b.r * 0.18, b.r * 0.28, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(b.r * 0.6, b.r * 0.18, b.r * 0.28, 0, TAU); ctx.fill();
      break;
    case 'bee':
      drawWings(b, flap, '#eef6ff');
      ctx.fillStyle = '#ffcf3f';
      ctx.beginPath(); ctx.ellipse(0, 0, b.r * 0.85, b.r * 0.55, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#3a3326'; ctx.lineWidth = 3.2;
      for (const off of [-3, 3]) { ctx.beginPath(); ctx.moveTo(off - 1, -b.r * 0.48); ctx.lineTo(off - 1, b.r * 0.48); ctx.stroke(); }
      ctx.fillStyle = '#3a3326';
      ctx.beginPath(); ctx.arc(b.r * 0.68, 0, b.r * 0.28, 0, TAU); ctx.fill();
      break;
    case 'beetle': {
      const open = !!b.armorOpen;
      const warn = open && b.armorT < (b.stats || CFG.BUGS.beetle).armorWarn;
      if (open) {
        // shell split open: bright, glowing body underneath, wings lifted apart
        const glow = warn ? 0.5 + Math.sin(G.t * 30) * 0.5 : 0.55 + Math.sin(G.t * 8) * 0.2;
        ctx.fillStyle = 'rgba(255,215,94,' + (0.18 + glow * 0.22) + ')';
        ctx.beginPath(); ctx.arc(0, 0, b.r * 1.35, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffd75e';
        ctx.beginPath(); ctx.ellipse(0, 0, b.r * 0.62, b.r * 0.48, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff6d2';
        ctx.beginPath(); ctx.ellipse(-b.r * 0.1, 0, b.r * 0.3, b.r * 0.22, 0, 0, TAU); ctx.fill();
        // two elytra swung out to the sides
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(-b.r * 0.15, side * b.r * 0.45);
          ctx.rotate(side * -0.75);
          ctx.fillStyle = '#4e4a38';
          ctx.beginPath(); ctx.ellipse(0, 0, b.r * 0.62, b.r * 0.32, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#6b6650';
          ctx.beginPath(); ctx.ellipse(-b.r * 0.1, -side * b.r * 0.08, b.r * 0.4, b.r * 0.14, 0, 0, TAU); ctx.fill();
          ctx.restore();
        }
      } else {
        // shell shut: one solid, sealed dome with a thick seam
        ctx.fillStyle = '#4e4a38';
        ctx.beginPath(); ctx.ellipse(0, 0, b.r * 0.95, b.r * 0.75, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#3c3929';
        ctx.beginPath(); ctx.ellipse(-b.r * 0.15, 0, b.r * 0.7, b.r * 0.6, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#1f1e16'; ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.moveTo(-b.r * 0.72, 0); ctx.lineTo(b.r * 0.72, 0); ctx.stroke();
      }
      ctx.fillStyle = '#2c2a20';
      ctx.beginPath(); ctx.arc(b.r * 0.78, 0, b.r * 0.3, 0, TAU); ctx.fill();
      break;
    }
    case 'grasshopper':
      // long folded hind legs, a slim body, a bright eye
      drawWings(b, flap * 0.5, '#e8ffe8');
      ctx.strokeStyle = '#4c8a3a'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-b.r * 0.2, side * b.r * 0.25);
        ctx.lineTo(-b.r * 0.55, side * b.r * 0.85);
        ctx.lineTo(b.r * 0.1, side * b.r * 0.95);
        ctx.stroke();
      }
      ctx.fillStyle = '#6fbf4e';
      ctx.beginPath(); ctx.ellipse(0, 0, b.r * 1.0, b.r * 0.32, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#8fdc6a';
      ctx.beginPath(); ctx.ellipse(-b.r * 0.25, 0, b.r * 0.35, b.r * 0.22, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2f4f26';
      ctx.beginPath(); ctx.arc(b.r * 0.9, 0, b.r * 0.32, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffe9a3';
      ctx.beginPath(); ctx.arc(b.r * 0.96, -b.r * 0.06, b.r * 0.12, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#4c8a3a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(b.r * 1.05, -b.r * 0.15); ctx.lineTo(b.r * 1.6, -b.r * 0.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(b.r * 1.05, b.r * 0.15); ctx.lineTo(b.r * 1.6, b.r * 0.5); ctx.stroke();
      break;
    case 'stick': {
      // walking stick: a kinked twig body with elbow-jointed legs, tinted just off the field
      const fc = (G.map && G.map.colors && G.map.colors.field) || '#a9c964';
      const shade = (hex, k) => {
        const n = parseInt(hex.slice(1), 16);
        const ch = s => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k)));
        return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')';
      };
      const body = shade(fc, 0.93), limb = shade(fc, 0.86), joint = shade(fc, 0.78);
      const L = b.r * 2.2;
      ctx.save();
      ctx.rotate(Math.sin(G.t * 1.6 + b.phase) * 0.05);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // three pairs of legs, each with an elbow, stepping one after another
      ctx.strokeStyle = limb; ctx.lineWidth = 2.6;
      for (const side of [-1, 1]) {
        for (const leg of [[-L * 0.5, -0.4], [0, 0.2], [L * 0.45, 0.8]]) {
          const ox = leg[0], dir = leg[1];
          // legs shuffle: each pair offsets its phase so they never move in lockstep
          const step = Math.sin(G.t * 5 + b.phase + ox * 0.02 + (side > 0 ? Math.PI : 0)) * b.r * 0.14;
          ctx.beginPath();
          ctx.moveTo(ox, side * b.r * 0.08);
          ctx.lineTo(ox + dir * b.r * 0.35 + step, side * b.r * 0.7);
          ctx.lineTo(ox + dir * b.r * 0.55 - b.r * 0.3 + step * 1.6, side * b.r * 1.25);
          ctx.stroke();
        }
      }
      // body: one kinked polyline, not a straight bar
      ctx.strokeStyle = body; ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-L, 0);
      ctx.lineTo(-L * 0.3, -b.r * 0.06);
      ctx.lineTo(L * 0.35, b.r * 0.06);
      ctx.lineTo(L * 0.7, 0);
      ctx.stroke();
      // segment joints
      ctx.fillStyle = joint;
      for (const jx of [-L * 0.3, L * 0.35]) { ctx.beginPath(); ctx.arc(jx, 0, 1.8, 0, TAU); ctx.fill(); }
      // head
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.ellipse(L * 0.78, 0, b.r * 0.28, b.r * 0.2, 0, 0, TAU); ctx.fill();
      // antennae, in the same green tint as the body - they twitch as it walks
      ctx.strokeStyle = body; ctx.lineWidth = 1.8;
      for (const side of [-1, 1]) {
        const wag = Math.sin(G.t * 3.2 + b.phase + side) * 0.12;
        ctx.beginPath();
        ctx.moveTo(L * 0.86, side * b.r * 0.06);
        ctx.quadraticCurveTo(L * 1.1, side * b.r * (0.22 + wag), L * 1.35, side * b.r * (0.3 + wag));
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'cricket':
      // dark body, long back legs, antennae
      ctx.strokeStyle = '#3c3a28'; ctx.lineWidth = 2.8; ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-b.r * 0.2, side * b.r * 0.2);
        ctx.lineTo(-b.r * 0.75, side * b.r * 0.8);
        ctx.lineTo(-b.r * 0.1, side * b.r * 0.95);
        ctx.stroke();
      }
      ctx.fillStyle = b.hopState === 'hop' ? '#8fbf5a' : '#5f7d3f';
      ctx.beginPath(); ctx.ellipse(0, 0, b.r * 1.0, b.r * 0.42, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2e3d1e';
      ctx.beginPath(); ctx.arc(b.r * 0.92, 0, b.r * 0.3, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#3c3a28'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(b.r * 1.1, -b.r * 0.1); ctx.lineTo(b.r * 1.7, -b.r * 0.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(b.r * 1.1, b.r * 0.1); ctx.lineTo(b.r * 1.7, b.r * 0.5); ctx.stroke();
      break;
    case 'ghostmoth':
      // a pale, translucent moth; while phased out it is only a very faint outline
      drawWings(b, flap, 'rgba(220,230,255,0.75)');
      ctx.fillStyle = 'rgba(236,240,255,0.85)';
      ctx.beginPath(); ctx.ellipse(0, 0, b.r * 0.55, b.r * 0.3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(160,170,210,0.55)';
      ctx.beginPath(); ctx.arc(b.r * 0.5, 0, b.r * 0.22, 0, TAU); ctx.fill();
      break;
    case 'spider': {
      // thread up to the top of the field
      ctx.save();
      ctx.strokeStyle = 'rgba(220,220,230,0.5)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(0, -b.thread - 6); ctx.lineTo(0, 0); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#2b2733'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const a = 0.6 + i * 0.45;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(Math.cos(a) * b.r, side * Math.sin(a) * b.r, Math.cos(a) * b.r * 1.5, side * Math.sin(a) * b.r * 1.5);
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#2b2733';
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#c0392b';
      for (const off of [-1, 1]) { ctx.beginPath(); ctx.arc(b.r * 0.2, off * b.r * 0.22, b.r * 0.12, 0, TAU); ctx.fill(); }
      break;
    }
    case 'coin': {
      const shine = 0.5 + Math.sin(G.t * 6 + b.phase) * 0.5;
      ctx.fillStyle = C.coinDark;
      ctx.beginPath(); ctx.arc(0, 0, b.r * 1.05, 0, TAU); ctx.fill();
      ctx.fillStyle = C.coin;
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.9, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,' + (0.35 + shine * 0.4) + ')';
      ctx.beginPath(); ctx.ellipse(-b.r * 0.25, -b.r * 0.25, b.r * 0.35, b.r * 0.2, -0.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.coinDark; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.55, 0, TAU); ctx.stroke();
      break;
    }
    default: {
      // buff bug: bright gem body with wings + an icon
      const def = BUFFS.find(x => x.id === b.buff) || BUFFS[0];
      drawWings(b, flap, '#ffffff', '#ffffff');
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.ellipse(0, 0, b.r * 0.9, b.r * 0.62, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.42, 0, TAU); ctx.fill();
      ctx.fillStyle = def.color;
      if (b.buff === 'rapid') {
        ctx.beginPath();
        ctx.moveTo(2, -b.r * 0.32); ctx.lineTo(-b.r * 0.22, b.r * 0.06);
        ctx.lineTo(-b.r * 0.02, b.r * 0.06); ctx.lineTo(-2, b.r * 0.32);
        ctx.lineTo(b.r * 0.22, -b.r * 0.06); ctx.lineTo(b.r * 0.02, -b.r * 0.06);
        ctx.closePath(); ctx.fill();
      } else if (b.buff === 'wide') {
        ctx.strokeStyle = def.color; ctx.lineWidth = 2.4;
        ctx.strokeRect(-b.r * 0.22, -b.r * 0.22, b.r * 0.44, b.r * 0.44);
        ctx.beginPath();
        ctx.moveTo(-b.r * 0.1, -b.r * 0.1); ctx.lineTo(-b.r * 0.36, -b.r * 0.36);
        ctx.moveTo(-b.r * 0.36, -b.r * 0.18); ctx.lineTo(-b.r * 0.36, -b.r * 0.36); ctx.lineTo(-b.r * 0.18, -b.r * 0.36);
        ctx.moveTo(b.r * 0.1, b.r * 0.1); ctx.lineTo(b.r * 0.36, b.r * 0.36);
        ctx.moveTo(b.r * 0.36, b.r * 0.18); ctx.lineTo(b.r * 0.36, b.r * 0.36); ctx.lineTo(b.r * 0.18, b.r * 0.36);
        ctx.stroke();
      } else if (b.buff === 'swarm') {
        for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(i * b.r * 0.2, 0, b.r * 0.1, 0, TAU); ctx.fill(); }
      } else {
        // calm: a pause glyph
        ctx.fillRect(-b.r * 0.22, -b.r * 0.22, b.r * 0.14, b.r * 0.44);
        ctx.fillRect(b.r * 0.06, -b.r * 0.22, b.r * 0.14, b.r * 0.44);
      }
    }
  }

  // antennae (butterfly and stick bug draw their own - or none)
  if (b.type !== 'butterfly' && b.type !== 'stick') {
  ctx.strokeStyle = '#33332a'; ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(b.r * 0.8, -2); ctx.lineTo(b.r * 1.18, -6);
  ctx.moveTo(b.r * 0.8, 2); ctx.lineTo(b.r * 1.18, 6);
  ctx.stroke();
  }
  ctx.restore();

  // swarm tint: a purple glow around bugs spawned while the swarm buff is active
  if (b.tint) {
    ctx.save();
    ctx.globalAlpha = 0.35 + Math.sin(G.t * 6 + b.phase) * 0.15;
    ctx.strokeStyle = b.tint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 5, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // telegraphs: wing flicker + dasher aim line
  const arch = (b.stats || CFG.BUGS[b.type]).archetype;
  const tel = (b.type === 'fly' && b.telT > 0) || (arch === 'dasher' && b.dashState === 'tele');
  if (tel) {
    const a = 0.4 + Math.sin(G.t * 40) * 0.25;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = C.white;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 9, 0, TAU);
    ctx.stroke();
    if (arch === 'dasher') {
      ctx.setLineDash([4, 7]);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x + Math.cos(b.heading) * 110, b.y + Math.sin(b.heading) * 110);
      ctx.stroke();
    }
    ctx.restore();
  }

  // special bugs: a lifetime ring
  if (b.life !== Infinity) {
    const maxLife = b.buff ? CFG.BUFF_LIFE : CFG.COIN_LIFE;
    const k = clamp(b.life / maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = b.buff ? (BUFFS.find(x => x.id === b.buff) || BUFFS[0]).color : C.coin;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 7, -Math.PI / 2, -Math.PI / 2 + TAU * k);
    ctx.stroke();
    ctx.restore();
  }
}

/* ==================== drawing: net ==================== */
function drawNet(n) {
  const sizing = n.state === 'sizing';
  const prog = sizing ? 0 : clamp(n.t / n.landT, 0, 1);
  const yoff = sizing ? 0 : -(1 - prog) * (1 - prog) * 46;
  const norm = sizeNorm(n);
  const alpha = !sizing && n.t > n.landT ? Math.max(0, 1 - (n.t - n.landT) / 0.3) : 1;
  const halfW = n.w / 2, halfH = n.h / 2;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(n.cx, n.cy + yoff);

  // shadow sharpens as the net falls
  ctx.fillStyle = 'rgba(0,0,0,' + (0.08 + 0.14 * prog) + ')';
  roundRect(-halfW + 6, -halfH - yoff + 8, n.w, n.h, 10);
  ctx.fill();

  // mesh: cream grid clipped to the rectangle
  ctx.save();
  ctx.beginPath();
  ctx.rect(-halfW, -halfH, n.w, n.h);
  ctx.clip();
  ctx.strokeStyle = C.white;
  ctx.globalAlpha = alpha * 0.22;
  ctx.lineWidth = 1.4;
  const step = Math.max(14, Math.min(n.w, n.h) / 5);
  for (let x = -halfW + step; x < halfW; x += step) {
    ctx.beginPath(); ctx.moveTo(x, -halfH); ctx.lineTo(x, halfH); ctx.stroke();
  }
  for (let y = -halfH + step; y < halfH; y += step) {
    ctx.beginPath(); ctx.moveTo(-halfW, y); ctx.lineTo(halfW, y); ctx.stroke();
  }
  ctx.restore();

  // rim: always white
  ctx.strokeStyle = C.white;
  ctx.lineWidth = 3 + 3 * norm;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.rect(-halfW, -halfH, n.w, n.h);
  ctx.stroke();

  // countdown: fills clockwise from the top-left corner, in the buff's colour
  if (!sizing) {
    const remain = 1 - prog;
    const per = 2 * (n.w + n.h);
    if (remain > 0.001) {
      ctx.strokeStyle = netBuffTint() || C.great;
      ctx.lineWidth = 4;
      ctx.setLineDash([per * remain, per]);
      ctx.beginPath();
      ctx.rect(-halfW, -halfH, n.w, n.h);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.restore();
}

function drawFx() {
  if (G.landFx) {
    const f = G.landFx, k = f.t / 0.5;
    ctx.save();
    ctx.globalAlpha = (1 - k) * 0.9;
    ctx.strokeStyle = f.color;
    ctx.lineWidth = 6 * (1 - k) + 1;
    roundRect(f.x - f.w / 2 * (1 + k * 0.5), f.y - f.h / 2 * (1 + k * 0.5), f.w * (1 + k * 0.5), f.h * (1 + k * 0.5), 12);
    ctx.stroke();
    ctx.restore();
  }
  if (G.nearFx) {
    const f = G.nearFx, k = f.t / 0.4;
    const pad = 4 + k * 8;
    ctx.save();
    ctx.globalAlpha = (1 - k) * 0.8;
    ctx.strokeStyle = C.white;
    ctx.setLineDash([3, 6]);
    ctx.lineWidth = 2;
    roundRect(f.x - f.w / 2 - pad, f.y - f.h / 2 - pad, f.w + pad * 2, f.h + pad * 2, 12);
    ctx.stroke();
    ctx.restore();
  }
}

/* ==================== drawing: HUD & screens ==================== */
function drawCoin(x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = C.coinDark;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  ctx.fillStyle = C.coin;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.85, 0, TAU); ctx.fill();
  ctx.strokeStyle = C.coinDark; ctx.lineWidth = r * 0.18;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, TAU); ctx.stroke();
  ctx.restore();
}

function drawBuffIcon(x, y, id, timeLeft, scale) {
  const def = BUFFS.find(b => b.id === id) || BUFFS[0];
  const lv = wallet.level(id);
  const dur = CFG.BUFF_DURATION + CFG.BUFF_DURATION_PER_LEVEL * Math.max(0, lv - 1);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale || 1, scale || 1);
  ctx.fillStyle = 'rgba(38,38,31,0.5)';
  ctx.beginPath(); ctx.arc(0, 0, 16, 0, TAU); ctx.fill();
  ctx.fillStyle = def.color;
  ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  if (id === 'rapid') {
    ctx.beginPath();
    ctx.moveTo(2, -7); ctx.lineTo(-4, 1); ctx.lineTo(0, 1); ctx.lineTo(-2, 7); ctx.lineTo(4, -1); ctx.lineTo(0, -1);
    ctx.closePath(); ctx.fill();
  } else if (id === 'wide') {
    // expanding net: a square frame with arrows pushing outward
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-4.5, -4.5, 9, 9);
    ctx.beginPath();
    ctx.moveTo(-2, -2); ctx.lineTo(-7, -7); ctx.moveTo(-7, -3.5); ctx.lineTo(-7, -7); ctx.lineTo(-3.5, -7);
    ctx.moveTo(2, 2); ctx.lineTo(7, 7); ctx.moveTo(7, 3.5); ctx.lineTo(7, 7); ctx.lineTo(3.5, 7);
    ctx.stroke();
  } else if (id === 'swarm') {
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(i * 4, 0, 2.2, 0, TAU); ctx.fill(); }
  } else {
    ctx.fillRect(-4.5, -4.5, 3, 9);
    ctx.fillRect(1.5, -4.5, 3, 9);
  }
  // countdown ring
  if (timeLeft != null) {
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 15, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(timeLeft / dur, 0, 1));
    ctx.stroke();
  }
  ctx.restore();
}

const multiMult = caught => caught <= 1 ? 1 : Math.min(CFG.MULTI_MAX, 1.3 + CFG.MULTI_STEP * (caught - 2));
// multi-catch bonus: 2 bugs = x1.3, +0.1 per extra bug, capping at x2.0
// quit button hit area, shared by the HUD drawing and the input handler
const QUIT_RECT = { x: 22, y: 22, w: 46, h: 30 };

function drawHUD() {
  // energy bar: at the very top, thin and long, tinted by the buff that affects it
  const bw = 560, bh = 18, bx = (CFG.BASE_W - bw) / 2, by = 14;
  const eMax = Math.max(5, G.energyMax || 100);
  const e = clamp(G.energy / eMax, 0, 1);
  const lag = clamp(G.energyLag / eMax, 0, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(bx, by, bw, bh, bh / 2);
  ctx.fill();

  // ghost trailing segment: drawn BEHIND the real bar, anchored at the bar's left edge,
  // in a darker shade. On a sudden change it keeps the old value, then shrinks back.
  if (G.energyGhostActive && Math.abs(lag - e) > 0.001) {
    const losing = lag > e;
    ctx.fillStyle = losing ? 'rgba(190,74,60,0.95)' : 'rgba(255,255,255,0.38)';
    roundRect(bx, by, Math.max(bh, bw * lag), bh, bh / 2);
    ctx.fill();
  }

  const low = e < 0.25;
  const col = energyBuffTint() || (e > 0.5 ? C.good : e > 0.25 ? C.great : C.bad);
  ctx.globalAlpha = low ? 0.65 + Math.sin(G.t * 10) * 0.35 : 1;
  ctx.fillStyle = col;
  roundRect(bx, by, Math.max(bh, bw * e), bh, bh / 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // floating delta (+NN) when a catch just refilled the bar
  if (G.energyDeltaT > 0) {
    ctx.globalAlpha = G.energyDeltaT;
    ctx.textAlign = 'left';
    ctx.fillStyle = C.good;
    ctx.font = '900 18px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('+' + Math.round(G.energyDelta), bx + bw + 12, by + bh / 2 - (1 - G.energyDeltaT) * 12);
    ctx.globalAlpha = 1;
  }

  // bug count right of the bar: current on field / current cap
  // while the swarm buff is active the cap is boosted, so show it in the swarm colour
  ctx.textAlign = 'center';
  ctx.fillStyle = G.buffs.swarm > 0 ? BUFF_TINT_FALLBACK.swarm : 'rgba(255,255,255,0.75)';
  ctx.font = '800 15px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(fieldCount() + '/' + (G.bugCapNow || 0), bx + bw + 44, by + bh / 2 + 1);

  // run timer left of the bar, same small style as the bug count
  const secs = Math.floor(G.elapsed);
  const clock = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '800 15px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(clock, bx - 44, by + bh / 2 + 1);

  // active buffs under the bar (small)
  let i = 0;
  const nBuffs = Object.keys(G.buffs).length;
  for (const id in G.buffs) {
    drawBuffIcon(CFG.BASE_W / 2 + (i - (nBuffs - 1) / 2) * 34, by + bh + 24, id, G.buffs[id], 0.8);
    i++;
  }

  // quit button (top-left): ends the run immediately
  ctx.save();
  ctx.translate(QUIT_RECT.x + QUIT_RECT.w / 2, QUIT_RECT.y + QUIT_RECT.h / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(-QUIT_RECT.w / 2, -QUIT_RECT.h / 2, QUIT_RECT.w, QUIT_RECT.h, QUIT_RECT.h / 2);
  ctx.fill();
  ctx.fillStyle = C.white;
  ctx.beginPath();
  ctx.moveTo(-6, -9); ctx.lineTo(7, 0); ctx.lineTo(-6, 9);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(7, -9, 3.5, 18);
  ctx.restore();
}

// the score sits INSIDE the field, under the bugs, dimmed so it blends into the map
function drawFieldScore() {
  if (G.mode !== 'play') return;
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.white;
  ctx.font = '900 120px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(String(Math.round(G.shown)), CFG.FIELD_CX, CFG.FIELD_CY);
  ctx.restore();
}

function drawGhostHint() {
  if (G.hintT <= 0 || G.mode !== 'play') return;
  const cyc = 1.7;
  const p = ((3 - G.hintT) % cyc) / cyc;
  const x0 = 430, y0 = 250;
  const s = CFG.RECT_MIN + (CFG.RECT_MAX - CFG.RECT_MIN) * 0.45 * Math.min(1, p * 1.5);
  const fade = Math.min(1, G.hintT) * (p > 0.85 ? (1 - p) / 0.15 : 1);
  ctx.save();
  ctx.globalAlpha = 0.55 * fade;
  ctx.strokeStyle = C.white;
  ctx.setLineDash([5, 7]);
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x0, y0, s, s * 0.8);
  ctx.setLineDash([]);
  ctx.fillStyle = C.white;
  ctx.beginPath(); ctx.arc(x0, y0, 6, 0, TAU); ctx.fill();
  const px = x0 + s, py = y0 + s * 0.8;
  ctx.beginPath(); ctx.arc(px, py, 13, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(px + 10, py + 9, 12, 8, 0.6, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawSpeaker(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.moveTo(-10, -4); ctx.lineTo(-4, -4); ctx.lineTo(3, -11);
  ctx.lineTo(3, 11); ctx.lineTo(-4, 4); ctx.lineTo(-10, 4);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 2;
  if (Sound.isMuted()) {
    ctx.beginPath(); ctx.moveTo(8, -7); ctx.lineTo(18, 7); ctx.moveTo(18, -7); ctx.lineTo(8, 7); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(4, 0, 9, -0.7, 0.7); ctx.stroke();
    ctx.beginPath(); ctx.arc(4, 0, 15, -0.7, 0.7); ctx.stroke();
  }
  ctx.restore();
}

function drawTitle() {
  drawMenu();
}

// One menu for both the start screen and the end-of-run screen:
// the only differences are the replay icon instead of the play triangle
// and the current run's score / earnings / medal.
function drawMenu() {
  const over = G.mode === 'over';
  const a = over ? clamp(G.overT / 0.25, 0, 1) : 1;
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(38,38,31,0.70)';
  ctx.fillRect(0, 0, CFG.BASE_W, CFG.BASE_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  G.titleRects = [];

  // icon: net mesh on the title, a replay arrow after a run
  ctx.save();
  ctx.translate(CFG.BASE_W / 2, 150);
  if (over) {
    ctx.strokeStyle = C.good; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.globalAlpha = a * (0.75 + Math.sin(G.t * 3) * 0.2);
    // a circular replay arrow: an open ring with a solid arrowhead at its end
    const rr = 32, a1 = -0.35, a2 = a1 + Math.PI * 1.65;
    ctx.beginPath();
    ctx.arc(0, 0, rr, a1, a2);
    ctx.stroke();
    const ex = Math.cos(a2) * rr, ey = Math.sin(a2) * rr;
    const tx = -Math.sin(a2), ty = Math.cos(a2);   // tangent (direction of travel)
    const nx = Math.cos(a2), ny = Math.sin(a2);    // radial
    const s = 13;
    ctx.fillStyle = C.good;
    ctx.beginPath();
    ctx.moveTo(ex + tx * s, ey + ty * s);
    ctx.lineTo(ex + nx * s * 0.62, ey + ny * s * 0.62);
    ctx.lineTo(ex - nx * s * 0.62, ey - ny * s * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = a;
  } else {
    ctx.strokeStyle = C.white; ctx.lineWidth = 5;
    ctx.strokeRect(-52, -42, 104, 84);
    ctx.globalAlpha = 0.3; ctx.lineWidth = 1.5;
    for (let i = -3; i <= 3; i++) {
      const fx = i / 3;
      ctx.beginPath(); ctx.moveTo(fx * 52, -42); ctx.lineTo(fx * 52, 42); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-52, fx * 42); ctx.lineTo(52, fx * 42); ctx.stroke();
    }
  }
  ctx.restore();

  if (over) {
    // current run's score, then what it earned
    ctx.fillStyle = C.white;
    ctx.font = '900 84px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(String(Math.round(G.overShown)), CFG.BASE_W / 2, 250);

    const earned = (G.lastMoney || 0) + (G.lastSurvival || 0);
    drawCoin(CFG.BASE_W / 2 - 34, 306, 12);
    ctx.textAlign = 'left';
    ctx.fillStyle = C.coin;
    ctx.font = '800 24px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('+' + earned, CFG.BASE_W / 2 - 14, 307);
    ctx.textAlign = 'center';

    const medal = medalFor(G.score);
    if (medal) {
      const stamp = G.overT > 0.35 ? Math.min(1, (G.overT - 0.35) / 0.15) : 0;
      const sq = 1 + Math.sin(stamp * Math.PI) * 0.25;
      if (stamp > 0) drawMedal(CFG.BASE_W / 2, 356, medal.color, stamp * sq);
    }
  } else {
    // play triangle
    const pulse = 0.75 + Math.sin(G.t * 3) * 0.2;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = C.good;
    ctx.beginPath();
    ctx.moveTo(CFG.BASE_W / 2 - 18, 262);
    ctx.lineTo(CFG.BASE_W / 2 + 30, 296);
    ctx.lineTo(CFG.BASE_W / 2 - 18, 330);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // highscore tag (on the over screen it lights up when the run set a record)
  const isRecord = over && G.score >= G.best && G.score > 0 && G.overT > 0.5;
  if (G.best > 0) {
    drawBestTag(CFG.BASE_W / 2, over ? 404 : 378, G.best, isRecord ? C.great : C.white, over ? a * (isRecord ? 1 : 0.7) : 0.8);
  }

  // map selector
  const maps = CFG.MAPS;
  const chipW = 168, chipH = 44, gap = 16;
  const totalW = maps.length * chipW + (maps.length - 1) * gap;
  const chipY = over ? 438 : 412;
  maps.forEach((m, i) => {
    const x = CFG.BASE_W / 2 - totalW / 2 + i * (chipW + gap), y = chipY;
    const on = m.id === G.mapId;
    ctx.fillStyle = on ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)';
    roundRect(x, y, chipW, chipH, chipH / 2);
    ctx.fill();
    if (on) {
      ctx.strokeStyle = C.good; ctx.lineWidth = 2.5;
      roundRect(x, y, chipW, chipH, chipH / 2);
      ctx.stroke();
    }
    // swatch of the map's field colour
    const mc = Object.assign({}, C, m.colors || {});
    ctx.fillStyle = mc.field;
    ctx.beginPath(); ctx.arc(x + 26, y + chipH / 2, 13, 0, TAU); ctx.fill();
    ctx.fillStyle = on ? C.white : 'rgba(255,255,255,0.6)';
    ctx.font = '800 18px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(m.name, x + 46, y + chipH / 2 + 1);
    ctx.textAlign = 'center';
    G.titleRects.push({ x, y, w: chipW, h: chipH, act: 'map', id: m.id });
  });

  // wallet
  const rowY = over ? 512 : 490;
  drawCoin(CFG.BASE_W / 2 - 40, rowY, 13);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.white;
  ctx.font = '800 24px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(String(wallet.money), CFG.BASE_W / 2 - 22, rowY + 1);

  // album button (left of centre) + shop button (right of centre, hidden while buffs are off)
  const abX = CFG.BUFFS_ENABLED ? CFG.BASE_W / 2 - 120 : CFG.BASE_W / 2, shX = CFG.BASE_W / 2 + 120;
  drawAlbumButton(abX, rowY);
  G.titleRects.push({ x: abX - 66, y: rowY - 20, w: 132, h: 40, act: 'album' });
  if (CFG.BUFFS_ENABLED) {
    drawShopButton(shX, rowY);
    G.titleRects.push({ x: shX - 66, y: rowY - 20, w: 132, h: 40, act: 'shop' });
  }

  drawSpeaker(CFG.BASE_W - 52, 40);
  ctx.globalAlpha = 1;
}

function drawAlbumButton(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(-66, -20, 132, 40, 20);
  ctx.fill();
  // little book glyph
  ctx.strokeStyle = C.white; ctx.lineWidth = 2.2; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-15, -10); ctx.lineTo(-15, 10); ctx.lineTo(0, 12); ctx.lineTo(15, 10); ctx.lineTo(15, -10);
  ctx.lineTo(0, -12); ctx.closePath(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(0, 12); ctx.stroke();
  // a tiny bug dot on each page
  ctx.fillStyle = C.white;
  ctx.beginPath(); ctx.arc(-7, -1, 2.2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(7, -1, 2.2, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawAlbum() {
  const mapId = G.albumMap || G.mapId;
  const m = mapById(mapId);
  const mc = Object.assign({}, C, m.colors || {});
  ctx.fillStyle = 'rgba(20,20,16,0.90)';
  ctx.fillRect(0, 0, CFG.BASE_W, CFG.BASE_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // map tabs at the top
  const maps = CFG.MAPS;
  const tabW = 150, tabH = 38, gap = 12;
  const totalW = maps.length * tabW + (maps.length - 1) * gap;
  maps.forEach((mm, i) => {
    const x = CFG.BASE_W / 2 - totalW / 2 + i * (tabW + gap), y = 40;
    const on = mm.id === mapId;
    const c2 = Object.assign({}, C, mm.colors || {});
    ctx.fillStyle = on ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.07)';
    roundRect(x, y, tabW, tabH, tabH / 2);
    ctx.fill();
    ctx.fillStyle = c2.field;
    ctx.beginPath(); ctx.arc(x + 22, y + tabH / 2, 10, 0, TAU); ctx.fill();
    ctx.fillStyle = on ? C.white : 'rgba(255,255,255,0.55)';
    ctx.font = '800 17px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(mm.name, x + 38, y + tabH / 2 + 1);
    ctx.textAlign = 'center';
  });

  // grid of every known bug on this map
  const keys = Object.keys(CFG.BUGS).filter(k => k !== 'coin' && !CFG.BUGS[k].buff);
  const cols = 6, cw = 132, ch = 118;
  const gridW = cols * cw;
  const gx0 = (CFG.BASE_W - gridW) / 2 + cw / 2;
  const gy0 = 150;
  keys.forEach((k, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const cx = gx0 + col * cw, cy = gy0 + row * ch;
    const known = album.has(mapId, k);
    const e = album.entry(mapId, k);
    ctx.fillStyle = known ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.04)';
    roundRect(cx - cw / 2 + 8, cy - ch / 2 + 8, cw - 16, ch - 16, 16);
    ctx.fill();
    // draw the bug itself (or a dark silhouette if unknown)
    const fake = { type: k, r: 18, x: 0, y: 0, head: -Math.PI / 2, head_rot: 0, phase: 0, flap: 1.2, spawnT: 1, life: Infinity, variant: e && e.prismatic ? 'prismatic' : (e && e.shiny ? 'shiny' : null), armorOpen: true, armorT: 9, dashState: 'hover', stats: CFG.BUGS[k] };
    ctx.save();
    ctx.translate(cx, cy - 10);
    if (known) {
      drawBug(fake);
    } else {
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(0, 0, 16, 12, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
    if (!known) {
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = '900 20px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('?', cx, cy - 10);
    }
    // caught count + variant badges (★ shiny, ◆ prismatic)
    if (known) {
      ctx.fillStyle = mc.field;
      ctx.font = '800 15px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('×' + e.n, cx, cy + 34);
      let bx = cx + 44;
      if (e.prismatic) {
        ctx.fillStyle = '#c8f0ff';
        ctx.font = '900 16px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText('◆', bx, cy - ch / 2 + 24);
        bx += 16;
      } else if (e.shiny) {
        ctx.fillStyle = '#ffe9a3';
        ctx.font = '900 16px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText('★', bx, cy - ch / 2 + 24);
      }
    }
  });

  const total = keys.length, got = keys.filter(k => album.has(mapId, k)).length;
  ctx.fillStyle = C.white;
  ctx.font = '800 20px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(got + ' / ' + total, CFG.BASE_W / 2, 560);

  // back glyph
  ctx.strokeStyle = C.white; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(68, 576); ctx.lineTo(52, 592); ctx.lineTo(68, 608); ctx.stroke();
  ctx.fillStyle = C.white;
  ctx.font = '800 20px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.globalAlpha = 0.7;
  ctx.fillText('×', CFG.BASE_W - 56, 592);
  ctx.globalAlpha = 1;
}

function drawShopButton(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(-66, -20, 132, 40, 20);
  ctx.fill();
  // little basket glyph
  ctx.strokeStyle = C.white; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(-14, -2); ctx.lineTo(-10, 10); ctx.lineTo(10, 10); ctx.lineTo(14, -2); ctx.closePath(); ctx.stroke();
  ctx.beginPath(); ctx.arc(-5, -2, 4, Math.PI, 0); ctx.arc(5, -2, 4, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = C.white;
  ctx.beginPath(); ctx.arc(-6, 5, 1.8, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 5, 1.8, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(6, 5, 1.8, 0, TAU); ctx.fill();
  // badge if something is affordable
  const afford = CFG.BUFFS_ENABLED && BUFFS.some(b => wallet.level(b.id) < CFG.BUFF_MAX_LEVEL && wallet.money >= CFG.BUFF_COST[wallet.level(b.id)]);
  if (afford) {
    ctx.fillStyle = C.good;
    ctx.beginPath(); ctx.arc(58, -14, 7, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawShop() {
  ctx.fillStyle = 'rgba(38,38,31,0.86)';
  ctx.fillRect(0, 0, CFG.BASE_W, CFG.BASE_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  drawCoin(CFG.BASE_W / 2 - 30, 92, 16);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.white;
  ctx.font = '900 36px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(String(wallet.money), CFG.BASE_W / 2 - 6, 94);

  G.shopRects = [];
  const cardW = 560, cardH = 90, gap = 16;
  const startY = 150;
  BUFFS.forEach((def, i) => {
    const x = (CFG.BASE_W - cardW) / 2, y = startY + i * (cardH + gap);
    const lv = wallet.level(def.id);
    const maxed = lv >= CFG.BUFF_MAX_LEVEL;
    const cost = maxed ? 0 : CFG.BUFF_COST[lv];
    const canBuy = !maxed && wallet.money >= cost;

    ctx.fillStyle = canBuy ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)';
    roundRect(x, y, cardW, cardH, 20);
    ctx.fill();

    drawBuffIcon(x + 56, y + cardH / 2, def.id, null, 1.5);

    // level pips
    for (let p = 0; p < CFG.BUFF_MAX_LEVEL; p++) {
      ctx.fillStyle = p < lv ? def.color : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(x + 120 + p * 22, y + cardH / 2 - 18, 7, 0, TAU);
      ctx.fill();
    }

    if (maxed) {
      ctx.fillStyle = C.good;
      ctx.font = '800 22px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('MAX', x + 120, y + cardH / 2 + 16);
    } else {
      drawCoin(x + 132, y + cardH / 2 + 16, 10);
      ctx.textAlign = 'left';
      ctx.fillStyle = canBuy ? C.white : 'rgba(255,255,255,0.45)';
      ctx.font = '800 22px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText(String(cost), x + 148, y + cardH / 2 + 17);
    }

    // buy glyph
    ctx.strokeStyle = canBuy ? C.good : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 4;
    const gx = x + cardW - 46, gy = y + cardH / 2;
    ctx.beginPath(); ctx.arc(gx, gy, 18, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(gx - 8, gy); ctx.lineTo(gx + 8, gy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(gx, gy - 8); ctx.lineTo(gx, gy + 8); ctx.stroke();

    G.shopRects.push({ x, y, w: cardW, h: cardH, id: def.id });
  });

  // back glyph
  ctx.strokeStyle = C.white; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(56, 588); ctx.lineTo(56, 588 - 0.01);
  ctx.moveTo(68, 576); ctx.lineTo(52, 592); ctx.lineTo(68, 608);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = C.white;
  ctx.font = '800 20px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.globalAlpha = 0.7;
  ctx.fillText('×', CFG.BASE_W - 56, 592);
  ctx.globalAlpha = 1;
}

function medalFor(score) {
  const M = CFG.MEDALS;
  if (score >= M[3]) return { i: 3, color: '#8fe3ff' };
  if (score >= M[2]) return { i: 2, color: '#ffd75e' };
  if (score >= M[1]) return { i: 1, color: '#cfd6dd' };
  if (score >= M[0]) return { i: 0, color: '#d0926a' };
  return null;
}

function drawMedal(x, y, color, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(-14, 6); ctx.lineTo(-26, 40); ctx.lineTo(-6, 30); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(14, 6); ctx.lineTo(26, 40); ctx.lineTo(6, 30); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.quadraticCurveTo(11, 0, 0, 11);
  ctx.quadraticCurveTo(-11, 0, 0, -11);
  ctx.fill();
  ctx.restore();
}

// "best" tag: a small trophy tint + the highscore number, used on the over/title screens
function drawBestTag(x, y, value, color, alpha) {
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  if (value <= 0) { ctx.restore(); return; }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 26px system-ui, -apple-system, Segoe UI, sans-serif';
  const txt = String(value);
  const tw = ctx.measureText(txt).width;
  const gx = x - tw / 2 - 20;
  ctx.fillStyle = color;
  // tiny trophy glyph
  ctx.beginPath();
  ctx.moveTo(gx - 7, y - 10); ctx.lineTo(gx + 7, y - 10);
  ctx.lineTo(gx + 7, y - 2);
  ctx.arc(gx, y - 2, 7, 0, Math.PI);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(gx - 2, y + 5, 4, 5);
  ctx.fillRect(gx - 6, y + 10, 12, 3);
  ctx.fillText(txt, x + 10, y);
  ctx.restore();
}

/* ==================== draw ==================== */
function draw() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, view.W, view.H);

  let sx = 0, sy = 0;
  if (G.shakeT > 0) { sx = rand(-1, 1) * G.shakeAmp; sy = rand(-1, 1) * G.shakeAmp; }

  ctx.save();
  ctx.translate(view.ox + sx * view.S, view.oy + sy * view.S);
  ctx.scale(view.S, view.S);

  // zoom-out camera: the field can grow while the frame stays fixed.
  // Only the world is zoomed - the HUD is drawn afterwards at 1:1.
  ctx.save();
  const z = G.camZoom || 1;
  if (z !== 1) {
    ctx.translate(CFG.BASE_W / 2, CFG.BASE_H / 2);
    ctx.scale(z, z);
    ctx.translate(-CFG.BASE_W / 2, -CFG.BASE_H / 2);
  }

  drawField();
  drawFieldScore();
  for (const n of G.netFade) drawNet(n);
  for (const b of G.bugs) drawBug(b);  if (G.net) drawNet(G.net);
  drawFx();

  for (const p of G.parts) {
    const a = 1 - p.t / p.life;
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (0.5 + a * 0.5), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of G.pops) {
    const k = p.t / p.life;
    ctx.globalAlpha = 1 - k;
    if (p.style === 'multi') {
      // multiplier: a touch bigger than the score text, in a cool colour, with a small pop
      const pop = 1 + Math.sin(Math.min(1, k * 4) * Math.PI) * 0.2;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(pop, pop);
      ctx.font = '900 28px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillStyle = '#9fe8ff';
      ctx.fillText(p.txt, 0, 0);
      ctx.restore();
    } else {
      ctx.fillStyle = p.color;
      ctx.font = '800 24px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText(p.txt, p.x, p.y);
    }
  }
  ctx.globalAlpha = 1;

  ctx.restore();   // end camera zoom

  if (G.mode === 'play') drawHUD();
  drawGhostHint();

  if (G.mode === 'title' || G.mode === 'over') drawMenu();
  if (G.mode === 'shop') drawShop();
  if (G.mode === 'album') drawAlbum();

  ctx.restore();
}

/* ==================== input ==================== */
let pointerId = null;

function handleTap(p) {
  // UI (HUD, menus, shop, album) is drawn at 1:1 screen space, but taps arrive in
  // world space (already divided by the camera zoom) - so map back for UI hit tests.
  const z = G.camZoom || 1;
  const s = {
    x: CFG.BASE_W / 2 + (p.x - CFG.BASE_W / 2) * z,
    y: CFG.BASE_H / 2 + (p.y - CFG.BASE_H / 2) * z,
  };
  if (G.mode === 'album') {
    // switch album map tab by tapping the top row
    const maps = CFG.MAPS;
    const tabW = 150, tabH = 38, gap = 12;
    const totalW = maps.length * tabW + (maps.length - 1) * gap;
    maps.forEach((mm, i) => {
      const x = CFG.BASE_W / 2 - totalW / 2 + i * (tabW + gap);
      if (s.x >= x && s.x <= x + tabW && s.y >= 40 && s.y <= 40 + tabH) G.albumMap = mm.id;
    });
    if (s.x > CFG.BASE_W - 110 && s.y > 540) G.mode = 'title';
    return;
  }
  if (G.mode === 'title' || G.mode === 'over') {
    // the over screen only becomes interactive shortly after it appears,
    // so a panic click at the end of a run doesn't restart instantly
    if (G.mode === 'over' && G.overT <= 0.4) return;
    if (s.x > CFG.BASE_W - 90 && s.y < 90) { Sound.toggle(); return; }
    for (const r of G.titleRects) {
      if (s.x >= r.x && s.x <= r.x + r.w && s.y >= r.y && s.y <= r.y + r.h) {
        if (r.act === 'map') { G.mapId = r.id; store.set('netdrop_map', r.id); }
        if (r.act === 'shop') { openShop(G.mode === 'over' ? 'over' : 'title'); return; }
        if (r.act === 'album') { G.mode = 'album'; G.albumMap = G.mapId; return; }
        return;
      }
    }
    startGame();
    return;
  }
  if (G.mode === 'shop') {
    for (const r of G.shopRects) {
      if (s.x >= r.x && s.x <= r.x + r.w && s.y >= r.y && s.y <= r.y + r.h) {
        if (wallet.buy(r.id)) Sound.buy(); else Sound.deny();
        return;
      }
    }
    if (s.x < 110 && s.y > 540) { G.mode = G.shopFrom || 'title'; return; }
    if (s.x > CFG.BASE_W - 110 && s.y > 540) { G.mode = G.shopFrom || 'title'; return; }
    return;
  }
  if (G.mode === 'play') {
    // quit button: end the run immediately (goes through the normal over flow)
    if (s.x >= QUIT_RECT.x && s.x <= QUIT_RECT.x + QUIT_RECT.w &&
        s.y >= QUIT_RECT.y && s.y <= QUIT_RECT.y + QUIT_RECT.h) {
      G.energy = 0;
      endGame();
      return;
    }
  }
  if (!inField(p)) return;
  beginNet(p.x, p.y, 'pointer');
}

cvs.addEventListener('pointerdown', e => {
  e.preventDefault();
  cvs.setPointerCapture && cvs.setPointerCapture(e.pointerId);
  pointerId = e.pointerId;
  handleTap(toWorld(e.clientX, e.clientY));
}, { passive: false });

cvs.addEventListener('pointermove', e => {
  if (e.pointerId !== pointerId) return;
  const p = toWorld(e.clientX, e.clientY);
  sizeNet(p.x, p.y);
});

function endPointer(e) {
  if (e.pointerId !== pointerId) return;
  pointerId = null;
  releaseNet();
}
cvs.addEventListener('pointerup', endPointer);
cvs.addEventListener('pointercancel', endPointer);
cvs.addEventListener('contextmenu', e => e.preventDefault());

window.addEventListener('keydown', e => {
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    if (G.mode === 'title') { startGame(); return; }
    if (G.mode === 'shop') { G.mode = G.shopFrom || 'title'; return; }
    if (G.mode === 'album') { G.mode = 'title'; return; }
    if (G.mode === 'over') { if (G.overT > 0.4) startGame(); return; }
    if (!G.net && G.cooldownT <= 0 && !e.repeat) {
      beginNet(G.kbAnchor.x, G.kbAnchor.y, 'kb');
      G.kbGrow = true;
    }
    return;
  }
  const step = 28;
  if (G.net && G.net.state === 'sizing' && G.net.src === 'kb') {
    const n = G.net;
    let dx = 0, dy = 0;
    if (e.code === 'ArrowLeft') dx = -step;
    if (e.code === 'ArrowRight') dx = step;
    if (e.code === 'ArrowUp') dy = -step;
    if (e.code === 'ArrowDown') dy = step;
    if (dx || dy) {
      const p = clampCorner(n.x1, n.y1, n.x2 + dx, n.y2 + dy);
      n.x2 = p.x; n.y2 = p.y;
      fitNet(n);
    }
    if (e.code.startsWith('Arrow')) { e.preventDefault(); return; }
  }
  if (e.code === 'ArrowLeft') G.kbAnchor.x = clamp(G.kbAnchor.x - step, F.l + 20, F.r - 20);
  if (e.code === 'ArrowRight') G.kbAnchor.x = clamp(G.kbAnchor.x + step, F.l + 20, F.r - 20);
  if (e.code === 'ArrowUp') G.kbAnchor.y = clamp(G.kbAnchor.y - step, F.t + 20, F.b - 20);
  if (e.code === 'ArrowDown') G.kbAnchor.y = clamp(G.kbAnchor.y + step, F.t + 20, F.b - 20);
  if (e.code.startsWith('Arrow')) e.preventDefault();
});

window.addEventListener('keyup', e => {
  if (e.code === 'Space') {
    G.kbGrow = false;
    releaseNet();
  }
});

/* ==================== loop ==================== */
applyMap(mapById(G.mapId));
fitField(CFG.FIELD_START);
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (G.freeze > 0) {
    G.freeze -= dt;
  } else {
    update(dt);
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

})();

