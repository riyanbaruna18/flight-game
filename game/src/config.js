// SKYLANE — Meridian Run. All tuning in one place: the valley, the plane,
// the ring course, the three difficulties and the palette. The world is in
// metres: +Z runs up the valley, X runs across it, Y is height above the
// valley floor. Speeds are m/s, angles are radians.
export const FIELD = {
  width: 1280,
  height: 800,
  horizonY: 0.46, // horizon as a fraction of the field height
  focal: 720, // projection focal length in pixels (about a 58 degree view)
  viewDistance: 1300, // how far ahead terrain is drawn, in metres
  cell: 40, // terrain grid spacing along Z
  colStep: 40, // terrain grid spacing across X
  halfWidth: 280, // terrain spans X -280..280
};

export const VALLEY = {
  floorHalf: 60, // |x| below this is flat valley floor
  wallStart: 220, // mountains rise from here outwards
  wallHeight: 150,
  riverHalf: 13, // the river ribbon is this wide
  waterY: 0.6,
  courseLength: 3600, // far runway sits at Z 3400..3600
};

export const RUNWAY = {
  near: { z0: 60, z1: 280, half: 14 },
  far: { z0: 3400, z1: 3620, half: 14 },
};

export const PLANE = {
  startX: 0,
  startY: 0,
  startZ: 120,
  maxSpeed: 96,
  stall: 32, // below this the plane sinks instead of flying
  thrust: 28, // acceleration at full throttle, m/s^2
  drag: 0.0035, // quadratic drag coefficient
  pitchRate: 0.55, // how fast the nose moves, rad/s
  maxPitch: 0.42,
  rollRate: 2.2,
  maxRoll: 0.85,
  turnRate: 0.008, // heading change per rad of bank per m/s
  fuelBurnIdle: 0.15, // fuel units per second at idle
  fuelBurnFull: 0.95, // extra burn at full throttle
  cruiseSpeed: 68, // the speed the course is tuned around
};

export const RINGS = {
  count: 8,
  radius: 14,
  score: 100,
  // The course winds up the valley: each ring's (x, height) is fixed by
  // design, its Z spreads evenly from the takeoff strip to the far runway.
  // The offsets stay modest so a heading swing between two rings is about
  // 20 degrees, a turn a player can make inside one leg.
  course: [
    { x: 0, y: 26 },
    { x: -48, y: 34 },
    { x: 52, y: 30 },
    { x: -28, y: 48 },
    { x: 64, y: 40 },
    { x: -64, y: 55 },
    { x: 26, y: 38 },
    { x: 0, y: 22 },
  ],
};

export const DIFFICULTY = {
  easy: {
    label: 'SANTAI',
    fuel: 130,
    stall: 28,
    ringRadius: 18,
    wind: 0,
    hint: 'Bahan bakar longgar, ring lebar, tanpa angin.',
  },
  normal: {
    label: 'NORMAL',
    fuel: 100,
    stall: 32,
    ringRadius: 14,
    wind: 6,
    hint: 'Kursus standar: hemat throttle di turunan.',
  },
  hard: {
    label: 'SULIT',
    fuel: 85,
    stall: 36,
    ringRadius: 11,
    wind: 12,
    hint: 'Bahan bakar ketat, ring kecil, angin kencang.',
  },
};

export const SCORE = {
  ring: 100,
  ringSpeedBonus: 40, // extra when a ring is taken fast
  landing: 300,
  timeBonusPerSecond: 4, // seconds under the 150 s par
  fuelBonusPerUnit: 2,
  parTime: 150,
};

export const BEST_KEY = 'skylane-best-score-v1';

export const PALETTE = {
  skyTop: '#2e6fb0',
  skyMid: '#7fb2dd',
  skyLow: '#cfe4f2',
  haze: '#cfe0ea',
  grass: '#5c8a46',
  grassDry: '#7d9a4e',
  rock: '#8b7f74',
  snow: '#e9eef3',
  water: '#3d7fb5',
  waterLight: '#6aa8d4',
  asphalt: '#3b4048',
  asphaltLine: '#e8e6da',
  ringNext: '#ffb02e',
  ringDone: '#3ecf6a',
  ringLater: '#e8eef3',
  ringMissed: '#e05252',
  planeBody: '#e8e2d2',
  planeWing: '#c8442c',
  planeTrim: '#2456a6',
  hudBg: 'rgba(10, 22, 38, 0.55)',
  hudText: '#f2f6f9',
  hudWarn: '#ffb02e',
  hudDanger: '#ff5a4e',
  panelBg: 'rgba(8, 20, 34, 0.82)',
  panelEdge: '#ffb02e',
};

export const FONT = {
  hud: '16px sans-serif',
  hudBold: 'bold 20px sans-serif',
  hudBig: 'bold 28px sans-serif',
  title: 'bold 64px sans-serif',
  subtitle: 'bold 24px sans-serif',
  body: '18px sans-serif',
  small: '14px sans-serif',
};
