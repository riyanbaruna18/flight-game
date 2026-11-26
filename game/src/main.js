// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens:
// title, play, paused and game over.
//
// ?seed=N fixes the valley. ?shot=start|play|rush|end (with &seed=N) stages
// that scene instead of running the loop, paints it once and sets
// window.__shotReady for a screenshot.
import { BEST_KEY } from './config.js';
import { createWorld, EVENT_CRASH, EVENT_FUEL_EMPTY, EVENT_LANDED, EVENT_MISS, EVENT_RING, EVENT_TAKEOFF, resetWorld, rollout, step } from './world.js';
import { ACTION_CONFIRM, ACTION_DIFF_1, ACTION_DIFF_2, ACTION_DIFF_3, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, drawGame, titleLayout } from './render.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this
    // visit only.
  }
}

function fitCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

fitCanvas();
window.addEventListener('resize', fitCanvas);

const input = createInput();
input.attach();
const audio = createAudio();

let screen = SCREEN_TITLE;
let selected = 'normal';
let best = readBest();
let world = createWorld(seed, selected);
let showHint = true;
let t = 0;
let lastStatus = '';

function announce(text) {
  if (text === lastStatus) return;
  lastStatus = text;
  statusEl.textContent = text;
}

function view() {
  return { screen, selected, best, t, showHint };
}

function startFlight() {
  resetWorld(world, selected);
  world.status = 'flying';
  screen = SCREEN_PLAY;
  showHint = true;
  audio.unlock();
  announce('Terbang! Lewati ring, hemat bahan bakar, mendarat di landasan jauh.');
}

function backToTitle() {
  resetWorld(world, selected);
  screen = SCREEN_TITLE;
  announce('SKYLANE Meridian Run. Pilih tingkat kesulitan, tekan Enter untuk terbang.');
}

function selectDifficulty(key) {
  if (selected === key) return;
  selected = key;
  resetWorld(world, selected);
}

function handleEvents(events) {
  if (events & EVENT_TAKEOFF) {
    audio.takeoff();
    announce('Lepas landas! Ikuti ring kuning.');
  }
  if (events & EVENT_RING) {
    audio.ring();
    announce(`Ring ${world.ringsHit} dari 8! Skor ${world.score}.`);
  }
  if (events & EVENT_MISS) {
    audio.miss();
    announce(`Ring terlewat. Skor ${world.score}.`);
  }
  if (events & EVENT_FUEL_EMPTY) {
    audio.fuelEmpty();
    announce('Bahan bakar habis! Meluncur ke landasan.');
  }
  if (events & EVENT_LANDED) {
    audio.land();
    if (world.score > best) {
      best = world.score;
      saveBest(best);
    }
    screen = SCREEN_OVER;
    announce(`Mendarat! Skor ${world.score}. Skor terbaik ${best}.`);
  }
  if (events & EVENT_CRASH) {
    audio.crash();
    if (world.score > best) {
      best = world.score;
      saveBest(best);
    }
    screen = SCREEN_OVER;
    announce(`Jatuh. Skor ${world.score}. Tekan Enter untuk terbang lagi.`);
  }
}

function handleActions() {
  for (const action of input.drainActions()) {
    audio.unlock();
    if (action === ACTION_MUTE) {
      audio.setMuted(!audio.isMuted());
      continue;
    }
    if (action === ACTION_DIFF_1) selectDifficulty('easy');
    if (action === ACTION_DIFF_2) selectDifficulty('normal');
    if (action === ACTION_DIFF_3) selectDifficulty('hard');
    if (action === ACTION_RESTART) {
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER) startFlight();
      continue;
    }
    if (action === ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) screen = SCREEN_PAUSED;
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
      continue;
    }
    if (action === ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE) startFlight();
      else if (screen === SCREEN_OVER) startFlight();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
  }
}

canvas.addEventListener('click', (event) => {
  audio.unlock();
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  if (screen === SCREEN_TITLE) {
    const layout = titleLayout(canvas.width, canvas.height);
    const keys = ['easy', 'normal', 'hard'];
    for (const row of layout.diffRows) {
      if (x >= row.x && x <= row.x + row.w && y >= row.y && y <= row.y + row.h) {
        selectDifficulty(keys[row.index]);
        return;
      }
    }
    startFlight();
  } else if (screen === SCREEN_OVER) {
    startFlight();
  } else if (screen === SCREEN_PAUSED) {
    screen = SCREEN_PLAY;
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === SCREEN_PLAY) screen = SCREEN_PAUSED;
});

// Screenshot staging: paint the fixed scene once and stop.
if (shot) {
  const staged = stageShot(shot);
  world = staged.state;
  drawGame(ctx, staged.state, staged.view, canvas.width, canvas.height);
  announce('Screenshot scene staged.');
  window.__shotReady = true;
} else {
  backToTitle();
  let last = performance.now();
  let accumulator = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    t += dt;
    handleActions();
    if (screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        const events = step(world, input.axes(), STEP);
        handleEvents(events);
        if (screen !== SCREEN_PLAY) break;
      }
      audio.update(world.plane.throttle, world.plane.speed, world.plane.airborne);
    } else if (screen === SCREEN_OVER && world.status === 'landed') {
      rollout(world, dt);
      audio.update(0, 0, false);
    } else {
      audio.update(0, 0, false);
    }
    drawGame(ctx, world, view(), canvas.width, canvas.height);
  }

  requestAnimationFrame(frame);
}
