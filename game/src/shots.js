// Deterministic screenshot scenes. Each shot builds a fixed world state and
// draws it with the game's own render code, so the screenshots are real
// renders of the game, not mockups. The Node harness calls drawShot with a
// pureimage context; the browser stages the same scenes for ?shot=... .
import { createWorld } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, drawGame } from './render.js';

export const SHOT_NAMES = ['start', 'play', 'rush', 'end'];

function baseState() {
  const state = createWorld(1, 'normal');
  state.status = 'flying';
  return state;
}

function shotStart() {
  const state = createWorld(1, 'normal');
  return {
    state,
    view: { screen: SCREEN_TITLE, selected: 'normal', best: 1240, t: 1.2, showHint: false },
  };
}

function shotPlay() {
  const state = baseState();
  const p = state.plane;
  p.x = 48;
  p.y = 28;
  p.z = 1180;
  p.heading = 0.05;
  p.pitch = 0.06;
  p.roll = 0.12;
  p.speed = 68;
  p.throttle = 0.7;
  p.fuel = 78;
  p.airborne = true;
  state.vy = 4;
  state.rings[0].state = 'done';
  state.rings[1].state = 'done';
  state.rings[2].state = 'next';
  state.nextRing = 2;
  state.ringsHit = 2;
  state.score = 240;
  state.elapsed = 38;
  state.wind = 4;
  return {
    state,
    view: { screen: SCREEN_PLAY, selected: 'normal', best: 1240, t: 3.4, showHint: false },
  };
}

function shotRush() {
  const state = baseState();
  const p = state.plane;
  p.x = 6;
  p.y = 24;
  p.z = 2980;
  p.heading = 0.02;
  p.pitch = -0.08;
  p.roll = -0.05;
  p.speed = 55;
  p.throttle = 0.35;
  p.fuel = 11;
  p.airborne = true;
  state.vy = -3;
  for (let i = 0; i < 7; i += 1) state.rings[i].state = 'done';
  state.rings[7].state = 'next';
  state.nextRing = 7;
  state.ringsHit = 7;
  state.score = 740;
  state.elapsed = 88;
  state.wind = -5;
  return {
    state,
    view: { screen: SCREEN_PLAY, selected: 'normal', best: 1240, t: 5.1, showHint: false },
  };
}

function shotEnd() {
  const state = baseState();
  const p = state.plane;
  p.x = 0;
  p.y = 0;
  p.z = 3500;
  p.heading = 0;
  p.speed = 0;
  p.throttle = 0;
  p.fuel = 18;
  p.airborne = false;
  for (const ring of state.rings) ring.state = 'done';
  state.nextRing = 8;
  state.ringsHit = 8;
  state.score = 1240;
  state.elapsed = 96;
  state.status = 'landed';
  return {
    state,
    view: { screen: SCREEN_OVER, selected: 'normal', best: 1240, t: 2.0, showHint: false },
  };
}

const BUILDERS = {
  start: shotStart,
  play: shotPlay,
  rush: shotRush,
  end: shotEnd,
};

export function stageShot(name) {
  const build = BUILDERS[name];
  if (!build) throw new Error(`unknown shot: ${name}`);
  return build();
}

export function drawShot(ctx, name) {
  const { state, view } = stageShot(name);
  drawGame(ctx, state, view, 1280, 800);
}
