// Every tuning number, colour, track and car in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. DUSKLINE DRIFT's look is a mountain dusk: deep violet sky-grass,
// ember-orange kerbs, floodlit asphalt.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds. */
export const STEP = 1 / 60;

/** Laps in one race. */
export const RACE_LAPS = 3;

/** Rivals on the grid besides the player. */
export const RIVAL_COUNT = 3;

/** Track half-width in world units (the road is 96 wide). */
export const TRACK_HALF_WIDTH = 48;

/** Speed shown as km/h is world speed times this. */
export const KMH_FACTOR = 0.55;

/** Boost: full meter is this many seconds of boost. */
export const BOOST_SECONDS = 2.5;

/** Drift builds this much boost per second while sliding at speed. */
export const BOOST_CHARGE_RATE = 0.45;

/** Countdown length before GO, in seconds. */
export const COUNTDOWN_SECONDS = 3.2;

export const BEST_KEY = 'duskline-drift.best';

/** The three circuits. Control points are a closed loop; the track builder turns
 *  them into a smooth spline. Each has its own character: Ridge is twisty, Harbour
 *  is fast and flowing, Canyon is long straights into hairpins. */
export const TRACKS = [
  {
    id: 'ember-ridge',
    name: 'Ember Ridge',
    tag: 'Twisty mountain loop',
    lengthNote: '3.9 km',
    points: [
      [1120, 745], [1380, 680], [1630, 610], [1860, 560], [2060, 630],
      [2190, 790], [2250, 1010], [2110, 1190], [1900, 1250], [1690, 1180],
      [1580, 1120], [1500, 1100], [1360, 1140], [1170, 1290],
      [990, 1360], [790, 1330], [620, 1220], [470, 1060], [400, 1010],
      [350, 940], [345, 880], [380, 830], [470, 800], [580, 830],
      [850, 795],
    ],
  },
  {
    id: 'harbour-loop',
    name: 'Harbour Loop',
    tag: 'Fast harbour sweeps',
    lengthNote: '4.4 km',
    points: [
      [360, 700], [700, 560], [1100, 480], [1500, 460], [1900, 520],
      [2150, 700], [2200, 950], [2000, 1150], [1600, 1250], [1200, 1230],
      [800, 1150], [450, 1000],
    ],
  },
  {
    id: 'canyon-cut',
    name: 'Canyon Cut',
    tag: 'Long straights, hairpins',
    lengthNote: '4.1 km',
    points: [
      [1500, 500], [2050, 560], [2250, 800], [2100, 1050], [1900, 1250],
      [1500, 1300], [1180, 1210], [1010, 1060], [880, 1020], [760, 1090],
      [640, 1140], [450, 1050], [300, 850], [300, 600], [900, 520],
    ],
  },
];

/** The four cars: same grid, different silhouettes and handling. No real-world names. */
export const CARS = [
  {
    id: 'comet', name: 'Comet', number: 7,
    body: '#ff7a1a', dark: '#b34d05', roof: '#ffd9b0',
    length: 34, width: 18,
    topSpeed: 415, accel: 265, grip: 0.86, driftGain: 1.0,
    blurb: 'Balanced all-rounder',
  },
  {
    id: 'mirage', name: 'Mirage', number: 12,
    body: '#19c2b8', dark: '#0b6f69', roof: '#c8fff8',
    length: 30, width: 20,
    topSpeed: 390, accel: 285, grip: 0.96, driftGain: 0.8,
    blurb: 'High grip, lower top',
  },
  {
    id: 'vandal', name: 'Vandal', number: 23,
    body: '#e83e8c', dark: '#93195c', roof: '#ffd0e8',
    length: 36, width: 17,
    topSpeed: 405, accel: 255, grip: 0.74, driftGain: 1.45,
    blurb: 'Drift charges boost',
  },
  {
    id: 'bulwark', name: 'Bulwark', number: 44,
    body: '#f5c518', dark: '#9c7d05', roof: '#fff3bf',
    length: 38, width: 19,
    topSpeed: 440, accel: 235, grip: 0.82, driftGain: 0.9,
    blurb: 'Fastest flat out',
  },
];

/** Rival liveries (the AI field): distinct colours and numbers, same handling range. */
export const RIVAL_LIVERIES = [
  { body: '#3b82f6', dark: '#1d4ed8', roof: '#dbeafe', number: 3, length: 34, width: 18 },
  { body: '#a855f7', dark: '#6b21a8', roof: '#f3e8ff', number: 17, length: 32, width: 19 },
  { body: '#22c55e', dark: '#166534', roof: '#dcfce7', number: 29, length: 36, width: 17 },
];

export const PALETTE = {
  grass: '#232b3a',
  grassDark: '#1b2230',
  grassLight: '#2c3850',
  dirt: '#3a2f28',
  asphalt: '#33363e',
  asphaltDark: '#2a2d34',
  roadEdge: '#e8e4d8',
  kerbRed: '#d64545',
  kerbWhite: '#f2efe6',
  centreLine: '#c9c2a8',
  startWhite: '#f5f5f5',
  startBlack: '#141414',
  tree: '#1e4d2e',
  treeDark: '#143522',
  treeTrunk: '#4a3220',
  tire: '#15161a',
  tireRing: '#2e3138',
  stand: '#4b3a5e',
  standRoof: '#6d4f8f',
  floodlight: '#ffe9a8',
  text: '#f2f0ea',
  muted: '#a8b0c0',
  dim: '#6b7484',
  gold: '#fbbf24',
  accent: '#ff7a1a',
  boost: '#38bdf8',
  good: '#4ade80',
  bad: '#f87171',
  panel: 'rgba(12, 14, 22, 0.82)',
  panelEdge: '#3a4152',
  hudShadow: 'rgba(0, 0, 0, 0.55)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Finish titles by position. */
export const FINISH_TITLES = {
  1: 'Ridge Champion',
  2: 'Podium Racer',
  3: 'Podium Racer',
  4: 'Backmarker — Run It Back',
};

/** Title-screen and results-screen button rectangles, in field coordinates. */
export const BUTTONS = {
  start: { x: 490, y: 592, width: 300, height: 56, label: 'START RACE', key: 'Enter' },
  again: { x: 490, y: 592, width: 300, height: 56, label: 'RACE AGAIN  (R)', key: 'KeyR' },
  change: { x: 490, y: 656, width: 300, height: 40, label: 'CHANGE CAR / TRACK', key: 'KeyC' },
};
