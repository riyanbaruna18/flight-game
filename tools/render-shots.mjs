// Render SKYLANE's four screenshots in Node with pureimage.
// Headless Chrome cannot start on this machine, so the shots are drawn
// by the game's own render code (game/src/shots.js) onto a pureimage
// canvas and encoded as JPEG. Not part of the shipped game.
import { createWriteStream } from 'node:fs';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('/home/hatch/workspace/makefun/gta6-render/node_modules/pureimage');

const REPO = '/home/hatch/workspace/makefun/flight-game';
const { drawShot, SHOT_NAMES } = await import(`${REPO}/game/src/shots.js`);

// Fonts: pureimage loads them asynchronously by default and fillText
// silently draws nothing until loaded, so load them synchronously here.
const regular = P.registerFont('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'DejaVu Sans');
const bold = P.registerFont('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'DejaVu Sans', 700);
regular.loadSync();
bold.loadSync();

const SPECS = [
  { name: 'start', file: '1-start.jpg' },
  { name: 'play', file: '2-play.jpg' },
  { name: 'rush', file: '3-rush.jpg' },
  { name: 'end', file: '4-end.jpg' },
];

if (SHOT_NAMES.join(',') !== SPECS.map((s) => s.name).join(',')) {
  throw new Error(`shot list mismatch: game has ${SHOT_NAMES.join(',')}`);
}

for (const spec of SPECS) {
  const img = P.make(1280, 800);
  // pureimage's font setter splits at the FIRST space, so "bold 20px DejaVu
  // Sans" parses as size NaN and draws nothing. Strip weight prefixes
  // through a proxy; the bold face registered above still applies (same
  // family name).
  const realCtx = img.getContext('2d');
  const ctx = new Proxy(realCtx, {
    set(target, prop, value) {
      if (prop === 'font' && typeof value === 'string') {
        value = value.replace(/^(bold|bolder|lighter|normal|italic|oblique)\s+/i, '');
      }
      target[prop] = value;
      return true;
    },
    get(target, prop) {
      const v = target[prop];
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  img.getContext = () => ctx;
  drawShot(ctx, spec.name);
  const out = `${REPO}/screenshots/${spec.file}`;
  await P.encodeJPEGToStream(img, createWriteStream(out), 85);
  const size = statSync(out).size;
  console.log(`${spec.file}: ${size} bytes`);
  if (size > 262144) throw new Error(`${spec.file} exceeds the 256 KiB cap`);
}

// Verify each file decodes back to 1280x800.
for (const spec of SPECS) {
  const buf = readFileSync(`${REPO}/screenshots/${spec.file}`);
  const img = await P.decodeJPEGFromStream(
    (await import('node:stream')).Readable.from(buf),
  );
  console.log(`${spec.file}: decoded ${img.width}x${img.height}`);
  if (img.width !== 1280 || img.height !== 800) {
    throw new Error(`${spec.file} has wrong dimensions`);
  }
}
console.log('all screenshots OK');
