// The world: the valley, the ring course, the plane and the flight rules.
// No drawing and no browser in here: step() advances one fixed 1/60 s step
// and reports what happened as bit flags, so the caller can react without
// the world knowing about screens or sound.
import { DIFFICULTY, FIELD, PLANE, RINGS, RUNWAY, SCORE, VALLEY } from './config.js';
import { createRandom, fbm } from './random.js';

export const EVENT_RING = 1;
export const EVENT_MISS = 2;
export const EVENT_LANDED = 4;
export const EVENT_CRASH = 8;
export const EVENT_FUEL_EMPTY = 16;
export const EVENT_TAKEOFF = 32;

// The river snakes up the middle of the valley.
export function riverX(z) {
  return 58 * Math.sin(z * 0.0042) + 22 * Math.sin(z * 0.0113 + 1.3);
}

function onRunway(x, z) {
  const near = z >= RUNWAY.near.z0 && z <= RUNWAY.near.z1;
  const far = z >= RUNWAY.far.z0 && z <= RUNWAY.far.z1;
  return Math.abs(x) <= RUNWAY.near.half + 2 && (near || far);
}

// Terrain height in metres. The floor is flat, the walls rise steeply with
// noise, and the river carves a channel down the middle.
export function heightAt(x, z) {
  if (onRunway(x, z)) return 0;
  const ax = Math.abs(x);
  const wall = Math.max(0, (ax - VALLEY.floorHalf) / (VALLEY.wallStart - VALLEY.floorHalf));
  const mountain =
    Math.pow(Math.min(wall, 1.6), 2.1) *
    VALLEY.wallHeight *
    (0.65 + 0.7 * fbm(x * 0.012, z * 0.009));
  const bumps = (fbm(x * 0.05 + 3, z * 0.045) - 0.5) * 7 * Math.min(1, wall * 2 + 0.15);
  let h = mountain + bumps;
  const dRiver = Math.abs(x - riverX(z));
  if (dRiver < 26) {
    const t = dRiver / 26;
    const carve = 1 - t * t * (3 - 2 * t);
    h = h * (1 - carve * 0.92) + 0.4 * carve;
  }
  return Math.max(0, h);
}

function buildRings(diff) {
  // The last ring sits about 350 m before the far runway, so there is a
  // real final approach: descend from the ring and flare onto the strip.
  const span = 3050 - 520;
  return RINGS.course.map((spot, i) => ({
    x: spot.x,
    y: spot.y,
    z: 520 + (span * i) / (RINGS.count - 1),
    radius: diff.ringRadius,
    state: 'later',
  }));
}

function buildTrees(random) {
  const trees = [];
  for (let i = 0; i < 420 && trees.length < 300; i += 1) {
    const x = (random() * 2 - 1) * (FIELD.halfWidth - 8);
    const z = random() * 3750;
    const h = heightAt(x, z);
    if (h > 16 || Math.abs(x) < 24) continue;
    if (Math.abs(x - riverX(z)) < 18) continue;
    if (onRunway(x, z)) continue;
    trees.push({ x, z, y: h, s: 0.8 + random() * 0.7 });
  }
  return trees;
}

function buildClouds(random) {
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: (random() * 2 - 1) * 340,
      z: random() * 3900,
      y: 150 + random() * 80,
      s: 34 + random() * 40,
    });
  }
  return clouds;
}

export function createWorld(seed, difficultyKey) {
  const diff = DIFFICULTY[difficultyKey] ?? DIFFICULTY.normal;
  const random = createRandom(seed);
  const state = {
    seed,
    difficultyKey,
    diff,
    plane: {
      x: PLANE.startX,
      y: PLANE.startY,
      z: PLANE.startZ,
      heading: 0,
      pitch: 0,
      roll: 0,
      speed: 0,
      throttle: 0,
      fuel: diff.fuel,
      airborne: false,
    },
    rings: buildRings(diff),
    nextRing: 0,
    trees: buildTrees(random),
    clouds: buildClouds(random),
    score: 0,
    ringsHit: 0,
    elapsed: 0,
    status: 'ready',
    wind: 0,
    fuelEmptyNoted: false,
    airborneAt: -10,
    vy: 0,
  };
  state.rings[0].state = 'next';
  return state;
}

export function resetWorld(state, difficultyKey) {
  const fresh = createWorld(state.seed, difficultyKey);
  for (const key of Object.keys(fresh)) state[key] = fresh[key];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// input: { pitch: -1..1 (+1 pulls the nose up), roll: -1..1 (+1 banks
// right), throttleUp: bool, throttleDown: bool }. dt is seconds.
export function step(state, input, dt) {
  const p = state.plane;
  const diff = state.diff;
  let events = 0;

  if (state.status !== 'flying') return events;
  state.elapsed += dt;

  // Throttle: the engine dies when the tank is dry.
  if (input.throttleUp) p.throttle = clamp(p.throttle + 0.55 * dt, 0, 1);
  if (input.throttleDown) p.throttle = clamp(p.throttle - 0.85 * dt, 0, 1);
  if (p.fuel <= 0) p.throttle = 0;

  // Nose and bank ease back toward level hands-off.
  p.pitch += input.pitch * PLANE.pitchRate * dt;
  if (input.pitch === 0) p.pitch *= 1 - 0.35 * dt;
  p.pitch = clamp(p.pitch, -PLANE.maxPitch, PLANE.maxPitch);
  p.roll += input.roll * PLANE.rollRate * dt;
  if (input.roll === 0) p.roll -= Math.sign(p.roll) * Math.min(Math.abs(p.roll), 0.9 * dt);
  p.roll = clamp(p.roll, -PLANE.maxRoll, PLANE.maxRoll);

  // A banked plane turns; a level one flies straight.
  p.heading += Math.sin(p.roll) * p.speed * PLANE.turnRate * dt;

  // Speed: thrust against drag and the climb's gravity bill.
  const stall = diff.stall;
  let accel = p.throttle * PLANE.thrust - PLANE.drag * p.speed * p.speed;
  if (p.airborne) accel -= 9.8 * Math.sin(p.pitch) * 0.4;
  else accel -= 2.5; // rolling resistance on the strip
  p.speed = clamp(p.speed + accel * dt, 0, PLANE.maxSpeed);

  // Wind: a slow lateral push that changes with time, shown on the HUD.
  state.wind =
    diff.wind *
    (Math.sin(state.elapsed * 0.07) * 0.7 + Math.sin(state.elapsed * 0.23 + 1.7) * 0.3);

  const prevZ = p.z;
  if (!p.airborne) {
    p.y = 0;
    if (p.speed > stall * 0.95 && p.pitch > 0.05) {
      p.airborne = true;
      state.airborneAt = state.elapsed;
      events |= EVENT_TAKEOFF;
    }
  } else {
    const sink = p.speed < stall ? (stall - p.speed) * 0.55 : 0;
    state.vy = p.speed * Math.sin(p.pitch) - sink;
    p.y += state.vy * dt;
  }

  p.x += Math.sin(p.heading) * Math.cos(p.pitch) * p.speed * dt + state.wind * 0.6 * dt;
  p.z += Math.cos(p.heading) * Math.cos(p.pitch) * p.speed * dt;
  p.x = clamp(p.x, -320, 320);
  if (p.z < 0) {
    p.z = 0;
    p.heading = 0;
  }

  // Fuel: idle burn plus throttle burn, about a hundred seconds a tank.
  p.fuel -= (PLANE.fuelBurnIdle + p.throttle * PLANE.fuelBurnFull) * dt;
  if (p.fuel <= 0) {
    p.fuel = 0;
    if (!state.fuelEmptyNoted) {
      state.fuelEmptyNoted = true;
      events |= EVENT_FUEL_EMPTY;
    }
  }

  // Rings: crossing a ring's plane decides it, fast passes pay more.
  if (state.nextRing < RINGS.count) {
    const ring = state.rings[state.nextRing];
    if (prevZ < ring.z && p.z >= ring.z) {
      const dx = p.x - ring.x;
      const dy = p.y - ring.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= ring.radius) {
        ring.state = 'done';
        state.ringsHit += 1;
        const fast = p.speed > PLANE.cruiseSpeed ? SCORE.ringSpeedBonus : 0;
        state.score += SCORE.ring + fast;
        events |= EVENT_RING;
      } else {
        ring.state = 'missed';
        events |= EVENT_MISS;
      }
      state.nextRing += 1;
      if (state.nextRing < RINGS.count) state.rings[state.nextRing].state = 'next';
    }
  }

  // Landing: slow, level and on the far strip, or it is a crash.
  const ground = heightAt(p.x, p.z);
  if (p.airborne) {
    const onFarStrip =
      p.z >= RUNWAY.far.z0 &&
      p.z <= RUNWAY.far.z1 &&
      Math.abs(p.x) <= RUNWAY.far.half;
    if (
      onFarStrip &&
      p.y <= 3.0 &&
      Math.abs(state.vy) <= 5.0 &&
      p.speed < 58 &&
      Math.abs(p.roll) < 0.3
    ) {
      state.status = 'landed';
      const timeBonus = Math.max(0, SCORE.parTime - state.elapsed) * SCORE.timeBonusPerSecond;
      state.score += SCORE.landing + Math.round(timeBonus) + Math.round(p.fuel * SCORE.fuelBonusPerUnit);
      events |= EVENT_LANDED;
    } else if (p.y <= ground + 1.2 && state.elapsed - state.airborneAt > 0.6) {
      // The 0.6 s grace after liftoff: the plane is still within a metre of
      // the strip while it climbs away, and that is not a crash.
      state.status = 'crashed';
      events |= EVENT_CRASH;
    }
  }

  return events;
}

// After landing the plane rolls out and stops; the world no longer steps.
export function rollout(state, dt) {
  const p = state.plane;
  p.speed = Math.max(0, p.speed - 14 * dt);
  p.z += Math.cos(p.heading) * p.speed * dt;
  p.y = 0;
}

export function nextRing(state) {
  return state.nextRing < RINGS.count ? state.rings[state.nextRing] : null;
}

export function isStalled(state) {
  const p = state.plane;
  return p.airborne && p.speed < state.diff.stall;
}

export function terrainAhead(state) {
  const p = state.plane;
  const ground = heightAt(p.x, p.z);
  return p.y - ground;
}
