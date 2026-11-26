// Drawing only: the world's state and the current screen in, pixels out.
// The 1280x800 playfield is scaled to fit the window and centred. Only
// plain canvas 2D calls are used (no gradients, no shadowBlur, no ellipse,
// no roundRect, no setLineDash) so the same code renders identically in a
// browser and in the Node screenshot harness.
import { FIELD, FONT, PALETTE, RINGS, RUNWAY, SCORE, VALLEY } from './config.js';
import { heightAt, isStalled, nextRing, riverX, terrainAhead } from './world.js';
import { fbm, valueNoise } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

// mix() is called on its own output as well as on hex palette colours, so
// it accepts both '#rrggbb' and the 'rgb(r,g,b)' it returns.
function parseColor(c) {
  if (c.charAt(0) === '#') return hexRgb(c);
  const m = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(c);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
}

function mix(a, b, t) {
  const ca = parseColor(a);
  const cb = parseColor(b);
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

function terrainColor(h, slope, vary, dist) {
  let base;
  if (h < 3) base = mix(PALETTE.grass, PALETTE.grassDry, vary);
  else if (h < 40) base = mix(mix(PALETTE.grass, PALETTE.grassDry, vary), PALETTE.rock, (h - 3) / 37);
  else if (h < 90) base = PALETTE.rock;
  else base = mix(PALETTE.rock, PALETTE.snow, clamp((h - 90) / 40, 0, 1));
  const shaded = mix(base, '#2a323c', clamp(slope * 0.1, 0, 0.25));
  return mix(shaded, PALETTE.haze, clamp(dist / FIELD.viewDistance, 0, 1) * 0.7);
}

// Camera: 16 m behind the plane, 5 m above it, looking along its heading.
function cameraFor(state) {
  const p = state.plane;
  return {
    x: p.x - Math.sin(p.heading) * 16,
    y: p.y + 5,
    z: p.z - Math.cos(p.heading) * 16,
    heading: p.heading,
  };
}

function project(cam, x, y, z, W, H) {
  const dx = x - cam.x;
  const dy = y - cam.y;
  const dz = z - cam.z;
  const sin = Math.sin(cam.heading);
  const cos = Math.cos(cam.heading);
  const fwd = dx * sin + dz * cos;
  if (fwd < 2) return null;
  const right = dx * cos - dz * sin;
  const s = FIELD.focal / fwd;
  return { x: W / 2 + right * s, y: H * FIELD.horizonY - dy * s, s, fwd };
}

// A point is hidden when the terrain halfway to it rises above the line of
// sight. Cheap occlusion for rings and clouds behind a ridge.
function lineOfSightClear(cam, x, y, z) {
  const mx = (cam.x + x) / 2;
  const mz = (cam.z + z) / 2;
  const losY = (cam.y + y) / 2;
  return heightAt(mx, mz) < losY - 2;
}

function drawSky(ctx, W, H, t) {
  const bands = 26;
  for (let i = 0; i < bands; i += 1) {
    const f = i / (bands - 1);
    const c = f < 0.5 ? mix(PALETTE.skyTop, PALETTE.skyMid, f * 2) : mix(PALETTE.skyMid, PALETTE.skyLow, (f - 0.5) * 2);
    ctx.fillStyle = c;
    ctx.fillRect(0, (H * FIELD.horizonY * f) | 0, W, Math.ceil((H * FIELD.horizonY) / bands) + 1);
  }
  // The sun, top right, with a soft halo of concentric discs.
  const sx = W * 0.82;
  const sy = H * 0.12;
  ctx.fillStyle = 'rgba(255, 244, 200, 0.18)';
  ctx.beginPath();
  ctx.arc(sx, sy, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 244, 200, 0.35)';
  ctx.beginPath();
  ctx.arc(sx, sy, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff6cf';
  ctx.beginPath();
  ctx.arc(sx, sy, 26, 0, Math.PI * 2);
  ctx.fill();
  void t;
}

function drawTerrain(ctx, state, cam, W, H) {
  const cell = FIELD.cell;
  const zStart = Math.floor((cam.z + 4) / cell) * cell;
  const rows = Math.floor(FIELD.viewDistance / cell);
  const trees = [...state.trees].sort((a, b) => b.z - a.z);
  let treeIndex = 0;

  for (let r = rows; r >= 0; r -= 1) {
    const z0 = zStart + r * cell;
    const z1 = z0 + cell;
    for (let x = -FIELD.halfWidth; x < FIELD.halfWidth; x += FIELD.colStep) {
      const x1 = x + FIELD.colStep;
      const h00 = heightAt(x, z0);
      const h10 = heightAt(x1, z0);
      const h11 = heightAt(x1, z1);
      const h01 = heightAt(x, z1);
      const a = project(cam, x, h00, z0, W, H);
      const b = project(cam, x1, h10, z0, W, H);
      const c = project(cam, x1, h11, z1, W, H);
      const d = project(cam, x, h01, z1, W, H);
      if (!a || !b || !c || !d) continue;
      const hAvg = (h00 + h10 + h11 + h01) / 4;
      const slope = Math.abs(h10 - h00) + Math.abs(h01 - h00) + Math.abs(h11 - h10);
      const vary = valueNoise(x * 0.08, z0 * 0.08);
      const dist = (a.fwd + b.fwd + c.fwd + d.fwd) / 4;
      ctx.fillStyle = terrainColor(hAvg, slope, vary, dist);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    }

    // The river ribbon for this row, drawn over the carved channel.
    const rx = riverX(z0 + cell / 2);
    const ra = project(cam, rx - VALLEY.riverHalf, VALLEY.waterY, z0, W, H);
    const rb = project(cam, rx + VALLEY.riverHalf, VALLEY.waterY, z0, W, H);
    const rc = project(cam, rx + VALLEY.riverHalf, VALLEY.waterY, z1, W, H);
    const rd = project(cam, rx - VALLEY.riverHalf, VALLEY.waterY, z1, W, H);
    if (ra && rb && rc && rd) {
      const dist = (ra.fwd + rb.fwd + rc.fwd + rd.fwd) / 4;
      ctx.fillStyle = mix(PALETTE.water, PALETTE.haze, clamp(dist / FIELD.viewDistance, 0, 1) * 0.55);
      ctx.beginPath();
      ctx.moveTo(ra.x, ra.y);
      ctx.lineTo(rb.x, rb.y);
      ctx.lineTo(rc.x, rc.y);
      ctx.lineTo(rd.x, rd.y);
      ctx.closePath();
      ctx.fill();
      // A lighter centre streak so the river reads at a distance.
      const sa = project(cam, rx - 3, VALLEY.waterY + 0.05, z0, W, H);
      const sb = project(cam, rx + 3, VALLEY.waterY + 0.05, z0, W, H);
      const sc = project(cam, rx + 3, VALLEY.waterY + 0.05, z1, W, H);
      const sd = project(cam, rx - 3, VALLEY.waterY + 0.05, z1, W, H);
      if (sa && sb && sc && sd) {
        ctx.fillStyle = mix(PALETTE.waterLight, PALETTE.haze, clamp(dist / FIELD.viewDistance, 0, 1) * 0.55);
        ctx.beginPath();
        ctx.moveTo(sa.x, sa.y);
        ctx.lineTo(sb.x, sb.y);
        ctx.lineTo(sc.x, sc.y);
        ctx.lineTo(sd.x, sd.y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Runway strips: dark asphalt with a dashed centre line.
    for (const strip of [RUNWAY.near, RUNWAY.far]) {
      if (z1 <= strip.z0 || z0 >= strip.z1) continue;
      const za = Math.max(z0, strip.z0);
      const zb = Math.min(z1, strip.z1);
      const a = project(cam, -strip.half, 0.35, za, W, H);
      const b = project(cam, strip.half, 0.35, za, W, H);
      const c = project(cam, strip.half, 0.35, zb, W, H);
      const d = project(cam, -strip.half, 0.35, zb, W, H);
      if (a && b && c && d) {
        const dist = (a.fwd + b.fwd + c.fwd + d.fwd) / 4;
        ctx.fillStyle = mix(PALETTE.asphalt, PALETTE.haze, clamp(dist / FIELD.viewDistance, 0, 1) * 0.5);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.closePath();
        ctx.fill();
        if (Math.floor(za / 60) % 2 === 0) {
          const da = project(cam, -0.9, 0.45, za, W, H);
          const db = project(cam, 0.9, 0.45, za, W, H);
          const dc = project(cam, 0.9, 0.45, Math.min(zb, za + 14), W, H);
          const dd = project(cam, -0.9, 0.45, Math.min(zb, za + 14), W, H);
          if (da && db && dc && dd) {
            ctx.fillStyle = PALETTE.asphaltLine;
            ctx.beginPath();
            ctx.moveTo(da.x, da.y);
            ctx.lineTo(db.x, db.y);
            ctx.lineTo(dc.x, dc.y);
            ctx.lineTo(dd.x, dd.y);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    }

    // Trees whose Z falls in this row, far to near with the terrain.
    while (treeIndex < trees.length && trees[treeIndex].z >= z1) treeIndex += 1;
    while (treeIndex < trees.length && trees[treeIndex].z >= z0) {
      const tree = trees[treeIndex];
      treeIndex += 1;
      const base = project(cam, tree.x, tree.y, tree.z, W, H);
      if (!base || base.fwd < 8 || base.fwd > 950) continue;
      if (base.x < -120 || base.x > W + 120 || base.y < -40 || base.y > H + 40) continue;
      const hPx = 11 * base.s * tree.s;
      const wPx = hPx * 0.42;
      ctx.fillStyle = '#4a6b2f';
      ctx.beginPath();
      ctx.moveTo(base.x - wPx, base.y);
      ctx.lineTo(base.x, base.y - hPx);
      ctx.lineTo(base.x + wPx, base.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#5d8a46';
      ctx.beginPath();
      ctx.moveTo(base.x - wPx * 0.7, base.y - hPx * 0.45);
      ctx.lineTo(base.x, base.y - hPx * 1.25);
      ctx.lineTo(base.x + wPx * 0.7, base.y - hPx * 0.45);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawClouds(ctx, state, cam, W, H) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  for (const cloud of state.clouds) {
    if (!lineOfSightClear(cam, cloud.x, cloud.y, cloud.z)) continue;
    const p = project(cam, cloud.x, cloud.y, cloud.z, W, H);
    if (!p || p.fwd < 10) continue;
    const r = cloud.s * p.s;
    if (r < 2 || p.x < -r * 2 || p.x > W + r * 2 || p.y < -r || p.y > H * 0.7) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, 0.42);
    ctx.beginPath();
    ctx.arc(-r * 0.55, 0, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -r * 0.18, r * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r * 0.6, 0, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function ringColor(state) {
  if (state === 'done') return PALETTE.ringDone;
  if (state === 'next') return PALETTE.ringNext;
  if (state === 'missed') return PALETTE.ringMissed;
  return PALETTE.ringLater;
}

function drawRings(ctx, state, cam, W, H, t) {
  for (const ring of state.rings) {
    if (!lineOfSightClear(cam, ring.x, ring.y, ring.z)) continue;
    const p = project(cam, ring.x, ring.y, ring.z, W, H);
    if (!p || p.fwd < 6) continue;
    const rPx = ring.radius * p.s;
    if (rPx < 1.5) continue;
    const color = ringColor(ring.state);
    const pulse = ring.state === 'next' ? 0.75 + 0.25 * Math.sin(t * 4) : 1;
    // Ground tether: a thin line down to the valley floor, for depth.
    const ground = project(cam, ring.x, heightAt(ring.x, ring.z), ring.z, W, H);
    if (ground) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
      ctx.lineWidth = Math.max(1, 1.5 * p.s);
      ctx.beginPath();
      ctx.moveTo(ground.x, ground.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.22 * pulse;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(3, rPx * 0.22);
    ctx.beginPath();
    ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.95 * pulse;
    ctx.lineWidth = Math.max(2, rPx * 0.07);
    ctx.beginPath();
    ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.5 * pulse;
    ctx.lineWidth = Math.max(1, rPx * 0.03);
    ctx.beginPath();
    ctx.arc(p.x, p.y, rPx * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Centre dot so a far ring still reads as a target.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.5, rPx * 0.06), 0, Math.PI * 2);
    ctx.fill();
  }
}

// The plane, seen from behind and above: the tail is near (bottom of the
// sprite), the nose points away up the valley. It banks with the roll and
// slides up and down the screen with the pitch.
function drawPlane(ctx, state, W, H, t) {
  const p = state.plane;
  const cam = cameraFor(state);
  const pos = project(cam, p.x, p.y + 2, p.z, W, H);
  if (!pos) return;
  const sx = pos.x;
  const sy = pos.y - p.pitch * 260 + Math.sin(t * 2.1) * 2;
  const s = clamp(1.15 - p.speed / 400, 0.85, 1.15);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(p.roll);
  ctx.scale(s, s);
  // Wings: a broad swept pair, red with white tips.
  ctx.fillStyle = PALETTE.planeWing;
  ctx.beginPath();
  ctx.moveTo(-88, 6);
  ctx.lineTo(-78, -10);
  ctx.lineTo(-16, -12);
  ctx.lineTo(-14, 4);
  ctx.lineTo(14, 4);
  ctx.lineTo(16, -12);
  ctx.lineTo(78, -10);
  ctx.lineTo(88, 6);
  ctx.lineTo(70, 12);
  ctx.lineTo(-70, 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2f6f9';
  ctx.fillRect(-86, -4, 12, 12);
  ctx.fillRect(74, -4, 12, 12);
  // Fuselage: wide at the tail, tapering to the nose far away.
  ctx.fillStyle = PALETTE.planeBody;
  ctx.beginPath();
  ctx.moveTo(-13, 30);
  ctx.lineTo(-9, -52);
  ctx.lineTo(-4, -62);
  ctx.lineTo(4, -62);
  ctx.lineTo(9, -52);
  ctx.lineTo(13, 30);
  ctx.closePath();
  ctx.fill();
  // Blue cheatline down the fuselage.
  ctx.fillStyle = PALETTE.planeTrim;
  ctx.beginPath();
  ctx.moveTo(-8, 26);
  ctx.lineTo(-5, -50);
  ctx.lineTo(5, -50);
  ctx.lineTo(8, 26);
  ctx.closePath();
  ctx.fill();
  // Tail: horizontal stabiliser and the vertical fin rising from it.
  ctx.fillStyle = PALETTE.planeWing;
  ctx.beginPath();
  ctx.moveTo(-34, 22);
  ctx.lineTo(-30, 12);
  ctx.lineTo(30, 12);
  ctx.lineTo(34, 22);
  ctx.lineTo(0, 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.planeTrim;
  ctx.beginPath();
  ctx.moveTo(-6, 20);
  ctx.lineTo(-4, -14);
  ctx.lineTo(0, -22);
  ctx.lineTo(4, -14);
  ctx.lineTo(6, 20);
  ctx.closePath();
  ctx.fill();
  // Wingtip navigation lights.
  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath();
  ctx.arc(-86, 2, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3ecf6a';
  ctx.beginPath();
  ctx.arc(86, 2, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  void t;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panelBg;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

function text(ctx, str, x, y, font, color, align) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function headingDeg(state) {
  return ((state.plane.heading * 180) / Math.PI % 360 + 360) % 360;
}

function drawCompass(ctx, state, W) {
  const h = headingDeg(state);
  const cx = W / 2;
  const y = 30;
  ctx.fillStyle = PALETTE.hudBg;
  ctx.fillRect(cx - 180, 8, 360, 46);
  const span = 100;
  const pxPerDeg = 360 / span;
  const dirs = { 0: 'U', 45: 'TL', 90: 'T', 135: 'TG', 180: 'S', 225: 'BD', 270: 'B', 315: 'BL' };
  for (let d = Math.floor((h - span / 2) / 15) * 15; d <= h + span / 2; d += 15) {
    const norm = ((d % 360) + 360) % 360;
    const dx = (d - h) * pxPerDeg;
    const x = cx + dx;
    const major = norm % 45 === 0;
    ctx.strokeStyle = 'rgba(242, 246, 249, 0.8)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, major ? 16 : 22);
    ctx.lineTo(x, 34);
    ctx.stroke();
    if (major) text(ctx, dirs[norm] ?? String(norm), x, 46, FONT.small, PALETTE.hudText, 'center');
  }
  // Centre caret and the numeric heading.
  ctx.fillStyle = PALETTE.ringNext;
  ctx.beginPath();
  ctx.moveTo(cx - 7, 10);
  ctx.lineTo(cx + 7, 10);
  ctx.lineTo(cx, 20);
  ctx.closePath();
  ctx.fill();
  text(ctx, `${String(Math.round(h)).padStart(3, '0')}°`, cx, 62, FONT.hudBold, PALETTE.hudText, 'center');
}

function bar(ctx, x, y, w, h, frac, color, bg) {
  ctx.fillStyle = bg || 'rgba(10, 22, 38, 0.6)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
}

function drawHud(ctx, state, W, H, t) {
  const p = state.plane;
  const knots = Math.round(p.speed * 1.944);
  const feet = Math.round(p.y * 3.281);
  // Left: score, rings, clock.
  ctx.fillStyle = PALETTE.hudBg;
  ctx.fillRect(16, 8, 210, 86);
  text(ctx, `SKOR ${state.score}`, 28, 26, FONT.hudBold, PALETTE.hudText);
  text(ctx, `RING ${state.ringsHit}/${RINGS.count}`, 28, 50, FONT.hud, PALETTE.hudText);
  const mins = Math.floor(state.elapsed / 60);
  const secs = Math.floor(state.elapsed % 60);
  text(ctx, `WAKTU ${mins}:${String(secs).padStart(2, '0')}`, 28, 74, FONT.hud, PALETTE.hudText);
  // Right: speed, altitude, throttle, fuel.
  ctx.fillStyle = PALETTE.hudBg;
  ctx.fillRect(W - 226, 8, 210, 86);
  text(ctx, `${knots} kt`, W - 28, 26, FONT.hudBold, PALETTE.hudText, 'right');
  text(ctx, `${feet} ft`, W - 28, 50, FONT.hud, PALETTE.hudText, 'right');
  text(ctx, 'THR', W - 214, 74, FONT.small, PALETTE.hudText);
  bar(ctx, W - 176, 66, 70, 12, p.throttle, '#ffb02e');
  text(ctx, 'BBM', W - 96, 74, FONT.small, PALETTE.hudText);
  const fuelFrac = p.fuel / state.diff.fuel;
  bar(ctx, W - 58, 66, 46, 12, fuelFrac, fuelFrac < 0.2 ? PALETTE.hudDanger : '#3ecf6a');
  // Compass tape on top centre.
  drawCompass(ctx, state, W);
  // Next-ring readout under the compass.
  const ring = nextRing(state);
  if (ring) {
    const dx = ring.x - p.x;
    const dy = ring.y - p.y;
    const dz = ring.z - p.z;
    const dist = Math.round(Math.sqrt(dx * dx + dy * dy + dz * dz));
    text(ctx, `RING ${state.nextRing + 1} · ${dist} m`, W / 2, 88, FONT.hudBold, PALETTE.ringNext, 'center');
  } else {
    text(ctx, 'MENUJU LANDASAN · JAGA KECEPATAN', W / 2, 88, FONT.hudBold, PALETTE.ringDone, 'center');
  }
  // Wind, bottom left.
  const windKt = Math.round(Math.abs(state.wind) * 1.944);
  ctx.fillStyle = PALETTE.hudBg;
  ctx.fillRect(16, H - 52, 190, 36);
  const arrow = state.wind >= 0 ? '→' : '←';
  text(ctx, `ANGIN ${arrow} ${windKt} kt`, 28, H - 34, FONT.hud, PALETTE.hudText);
  // Minimap, bottom right: the valley strip, runways, rings and the plane.
  const mapX = W - 186;
  const mapY = H - 178;
  const mapW = 170;
  const mapH = 150;
  ctx.fillStyle = PALETTE.hudBg;
  ctx.fillRect(mapX - 8, mapY - 8, mapW + 16, mapH + 16);
  ctx.fillStyle = '#2c4a2c';
  ctx.fillRect(mapX, mapY, mapW, mapH);
  ctx.strokeStyle = PALETTE.water;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= 24; i += 1) {
    const z = (i / 24) * 3700;
    const mx = mapX + ((riverX(z) + 320) / 640) * mapW;
    const my = mapY + (z / 3700) * mapH;
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.lineTo(mx, my);
  }
  ctx.stroke();
  for (const strip of [RUNWAY.near, RUNWAY.far]) {
    const my0 = mapY + (strip.z0 / 3700) * mapH;
    const my1 = mapY + (strip.z1 / 3700) * mapH;
    ctx.fillStyle = '#e8e6da';
    ctx.fillRect(mapX + mapW / 2 - 2, my0, 4, my1 - my0);
  }
  for (const r of state.rings) {
    const mx = mapX + ((r.x + 320) / 640) * mapW;
    const my = mapY + (r.z / 3700) * mapH;
    ctx.fillStyle = ringColor(r.state);
    ctx.beginPath();
    ctx.arc(mx, my, r.state === 'next' ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const px = mapX + ((p.x + 320) / 640) * mapW;
  const py = mapY + (p.z / 3700) * mapH;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(Math.PI - p.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(5, 6);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Warnings, centre screen.
  const blink = Math.floor(t * 2.4) % 2 === 0;
  let warn = null;
  let warnColor = PALETTE.hudWarn;
  if (p.fuel <= 0 && state.status === 'flying') {
    warn = 'MESIN MATI — MELUNCUR KE LANDASAN';
    warnColor = PALETTE.hudDanger;
  } else if (isStalled(state)) {
    warn = 'STALL — TURUNKAN HIDUNG, TAMBAH THROTTLE';
    warnColor = PALETTE.hudDanger;
  } else if (state.status === 'flying' && p.airborne && terrainAhead(state) < 12 && state.vy < 0) {
    warn = 'PULL UP';
    warnColor = PALETTE.hudDanger;
  } else if (fuelFrac < 0.2 && fuelFrac > 0) {
    warn = 'BAHAN BAKAR MENIPIS';
  }
  if (warn && blink) {
    text(ctx, warn, W / 2, H * 0.3, FONT.hudBig, warnColor, 'center');
  }
}

// Fixed layout for the title screen, shared with the click handling.
export function titleLayout(W, H) {
  const cx = W / 2;
  return {
    panel: { x: cx - 340, y: 96, w: 680, h: 560 },
    diffRows: [0, 1, 2].map((i) => ({ x: cx - 290, y: 330 + i * 56, w: 580, h: 46, index: i })),
  };
}

function drawTitle(ctx, state, view, W, H, t) {
  const layout = titleLayout(W, H);
  const { x, y, w, h } = layout.panel;
  panel(ctx, x, y, w, h);
  text(ctx, 'SKYLANE', W / 2, y + 58, FONT.title, PALETTE.hudText, 'center');
  text(ctx, 'MERIDIAN RUN', W / 2, y + 104, FONT.subtitle, PALETTE.ringNext, 'center');
  text(ctx, 'Terbang menyusuri lembah, lewati 8 ring, mendarat di landasan jauh.', W / 2, y + 148, FONT.body, PALETTE.hudText, 'center');
  text(ctx, 'Jaga throttle: bahan bakar cukup untuk satu kali terbang.', W / 2, y + 174, FONT.body, PALETTE.hudText, 'center');
  text(ctx, 'PILIH TINGKAT KESULITAN', W / 2, y + 216, FONT.hudBold, PALETTE.ringNext, 'center');
  const keys = ['easy', 'normal', 'hard'];
  const labels = ['1', '2', '3'];
  layout.diffRows.forEach((row, i) => {
    const key = keys[i];
    const diff = state.diff;
    const selected = view.selected === key;
    ctx.fillStyle = selected ? 'rgba(255, 176, 46, 0.25)' : 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(row.x, row.y, row.w, row.h);
    ctx.strokeStyle = selected ? PALETTE.ringNext : 'rgba(242, 246, 249, 0.35)';
    ctx.lineWidth = selected ? 2 : 1;
    ctx.strokeRect(row.x, row.y, row.w, row.h);
    const d = { easy: 'SANTAI', normal: 'NORMAL', hard: 'SULIT' }[key];
    const hint = { easy: 'BBM longgar, ring lebar, tanpa angin', normal: 'Kursus standar', hard: 'BBM ketat, ring kecil, angin kencang' }[key];
    text(ctx, `${labels[i]}  ${d}`, row.x + 16, row.y + 23, FONT.hudBold, PALETTE.hudText);
    text(ctx, hint, row.x + 210, row.y + 23, FONT.body, PALETTE.hudText);
    void diff;
  });
  text(ctx, '↑ / ↓  hidung naik–turun      ← / →  belok (bank)', W / 2, y + 420, FONT.body, PALETTE.hudText, 'center');
  text(ctx, 'W / S  throttle      P  jeda      M  suara', W / 2, y + 448, FONT.body, PALETTE.hudText, 'center');
  if (view.best > 0) text(ctx, `SKOR TERBAIK: ${view.best}`, W / 2, y + 484, FONT.hudBold, PALETTE.ringNext, 'center');
  const blink = Math.floor(t * 1.6) % 2 === 0;
  if (blink) text(ctx, 'TEKAN ENTER / KLIK UNTUK TERBANG', W / 2, y + 522, FONT.hudBold, PALETTE.hudText, 'center');
}

function drawOver(ctx, state, view, W, H) {
  const cx = W / 2;
  const cy = H / 2;
  panel(ctx, cx - 300, cy - 190, 600, 380);
  const landed = state.status === 'landed';
  const title = landed ? 'MENDARAT!' : state.status === 'crashed' ? 'JATUH!' : 'BAHAN BAKAR HABIS';
  const color = landed ? PALETTE.ringDone : PALETTE.hudDanger;
  const titleFont = title.length > 10 ? FONT.hudBig : FONT.title;
  text(ctx, title, cx, cy - 140, titleFont, color, 'center');
  text(ctx, `Ring dilewati: ${state.ringsHit} / ${RINGS.count}`, cx, cy - 78, FONT.hudBold, PALETTE.hudText, 'center');
  const mins = Math.floor(state.elapsed / 60);
  const secs = Math.floor(state.elapsed % 60);
  text(ctx, `Waktu: ${mins}:${String(secs).padStart(2, '0')}`, cx, cy - 44, FONT.body, PALETTE.hudText, 'center');
  text(ctx, `Bahan bakar tersisa: ${Math.round(state.plane.fuel)}`, cx, cy - 12, FONT.body, PALETTE.hudText, 'center');
  text(ctx, `SKOR: ${state.score}`, cx, cy + 34, FONT.hudBig, PALETTE.ringNext, 'center');
  text(ctx, `Skor terbaik: ${Math.max(view.best, state.score)}`, cx, cy + 74, FONT.body, PALETTE.hudText, 'center');
  text(ctx, 'ENTER / KLIK — terbang lagi', cx, cy + 128, FONT.hudBold, PALETTE.hudText, 'center');
}

function drawPaused(ctx, W, H) {
  panel(ctx, W / 2 - 240, H / 2 - 110, 480, 220);
  text(ctx, 'JEDA', W / 2, H / 2 - 62, FONT.title, PALETTE.hudText, 'center');
  text(ctx, 'P — lanjut terbang', W / 2, H / 2 - 8, FONT.body, PALETTE.hudText, 'center');
  text(ctx, 'R — mulai dari awal', W / 2, H / 2 + 26, FONT.body, PALETTE.hudText, 'center');
  text(ctx, 'M — suara hidup/mati', W / 2, H / 2 + 60, FONT.body, PALETTE.hudText, 'center');
}

// view: { screen, selected, best, t, showHint }
export function drawGame(ctx, state, view, W, H) {
  const t = view.t || 0;
  drawSky(ctx, W, H, t);
  // Base ground below the horizon: any pixel no terrain quad reaches (the
  // strip right under the camera) reads as valley floor, not black. Plain
  // grass green matches the flat floor quads next to it.
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, Math.floor(H * FIELD.horizonY), W, H - Math.floor(H * FIELD.horizonY));
  const cam = cameraFor(state);
  drawTerrain(ctx, state, cam, W, H);
  drawClouds(ctx, state, cam, W, H);
  drawRings(ctx, state, cam, W, H, t);
  if (view.screen !== SCREEN_TITLE) drawPlane(ctx, state, W, H, t);
  if (view.screen === SCREEN_PLAY || view.screen === SCREEN_PAUSED) {
    drawHud(ctx, state, W, H, t);
    if (view.showHint && state.elapsed < 9) {
      text(ctx, '↑↓ hidung · ←→ belok · W/S throttle · P jeda', W / 2, H - 70, FONT.hudBold, PALETTE.hudText, 'center');
    }
  }
  if (view.screen === SCREEN_TITLE) drawTitle(ctx, state, view, W, H, t);
  if (view.screen === SCREEN_OVER) drawOver(ctx, state, view, W, H);
  if (view.screen === SCREEN_PAUSED) drawPaused(ctx, W, H);
}

export { SCORE, VALLEY, fbm };
