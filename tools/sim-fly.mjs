// Headless playability probe: fly the whole course with a simple autopilot
// (aim at the next ring, keep speed in the cruise band, flare onto the far
// runway) and report whether the game is completable on each difficulty.
// Not part of the shipped game.
import { createWorld, step, EVENT_RING, EVENT_LANDED, EVENT_CRASH } from '/home/hatch/workspace/makefun/flight-game/game/src/world.js';

function fly(difficultyKey) {
  const world = createWorld(1, difficultyKey);
  world.status = 'flying';
  const dt = 1 / 60;
  let events = 0;
  let steps = 0;
  let rings = 0;
  const log = [];
  while (steps < 60 * 240) {
    steps += 1;
    const p = world.plane;
    const ring = world.nextRing < 8 ? world.rings[world.nextRing] : null;
    // Target: the next ring, then the far runway threshold, low and slow.
    const tx = ring ? ring.x : 0;
    const ty = ring ? ring.y : 1.5;
    const tz = ring ? ring.z : 3420;
    const dx = tx - p.x;
    const dz = Math.max(1, tz - p.z);
    const dy = ty - p.y;
    const wantHeading = Math.atan2(dx, dz);
    let dHeading = wantHeading - p.heading;
    while (dHeading > Math.PI) dHeading -= Math.PI * 2;
    while (dHeading < -Math.PI) dHeading += Math.PI * 2;
    // Bank toward the heading error, damped by the current bank.
    const rollCmd = Math.max(-1, Math.min(1, dHeading * 4 - p.roll * 1.5));
    // Pitch: aim for the target height with damping on the vertical speed,
    // so the plane does not overshoot and porpoise between rings.
    const wantPitch = Math.max(-0.35, Math.min(0.35, dy * 0.03 - world.vy * 0.03));
    const pitchCmd = Math.max(-1, Math.min(1, (wantPitch - p.pitch) * 4));
    // Throttle: hold cruise speed, slow to landing speed on final, and
    // idle once over the threshold.
    const onFinal = !ring && tz - p.z < 600;
    const wantSpeed = onFinal ? 42 : 68;
    const throttleUp = p.speed < wantSpeed && !(onFinal && tz - p.z < 120);
    const throttleDown = p.speed > wantSpeed + 6 || (onFinal && tz - p.z < 120);
    const input = { pitch: pitchCmd, roll: rollCmd, throttleUp, throttleDown };
    const ev = step(world, input, dt);
    events |= ev;
    if (ev & EVENT_RING) {
      rings += 1;
      log.push(`ring ${rings} at ${world.elapsed.toFixed(1)}s, fuel ${p.fuel.toFixed(0)}, speed ${p.speed.toFixed(0)}`);
    }
    if (ev & EVENT_LANDED) {
      log.push(`LANDED at ${world.elapsed.toFixed(1)}s, score ${world.score}, fuel ${p.fuel.toFixed(0)}`);
      break;
    }
    if (ev & EVENT_CRASH) {
      log.push(`CRASHED at ${world.elapsed.toFixed(1)}s, z=${p.z.toFixed(0)} y=${p.y.toFixed(1)} speed=${p.speed.toFixed(0)}`);
      break;
    }
    if (world.elapsed > 200) {
      log.push(`TIMEOUT at z=${p.z.toFixed(0)} y=${p.y.toFixed(1)}`);
      break;
    }
  }
  console.log(`--- ${difficultyKey}: status=${world.status} rings=${rings} score=${world.score} time=${world.elapsed.toFixed(1)}s fuel=${world.plane.fuel.toFixed(1)}`);
  for (const line of log) console.log('   ', line);
}

for (const d of ['easy', 'normal', 'hard']) fly(d);
